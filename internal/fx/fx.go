package fx

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"sync"
	"time"
)

type Rate struct {
	Base      string    `json:"base"`
	Quote     string    `json:"quote"`
	Rate      float64   `json:"rate"`
	Date      string    `json:"date"`
	FetchedAt time.Time `json:"fetched_at"`
	Stale     bool      `json:"stale"`
}

type Service struct {
	client    *http.Client
	ttl       time.Duration
	endpoints []string

	mu       sync.Mutex
	cached   Rate
	hasCache bool
	inflight bool
}

var defaultEndpoints = []string{
	"https://api.frankfurter.dev/v2/rate/usd/bdt",
	"https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json",
	"https://latest.currency-api.pages.dev/v1/currencies/usd.json",
}

func NewService() *Service {
	return NewServiceWithEndpoints(&http.Client{Timeout: 5 * time.Second}, time.Hour, defaultEndpoints)
}

func NewServiceWithEndpoints(client *http.Client, ttl time.Duration, endpoints []string) *Service {
	return &Service{client: client, ttl: ttl, endpoints: endpoints}
}

func (s *Service) GetUSDBDT() (Rate, error) {
	s.mu.Lock()
	if s.hasCache && time.Since(s.cached.FetchedAt) < s.ttl {
		rate := s.cached
		s.mu.Unlock()
		return rate, nil
	}
	if s.inflight {
		rate := s.cached
		hasCache := s.hasCache
		s.mu.Unlock()
		if hasCache {
			rate.Stale = true
			return rate, nil
		}
		return Rate{}, errors.New("exchange rate is being fetched")
	}
	s.inflight = true
	s.mu.Unlock()

	rate, err := s.fetch()

	s.mu.Lock()
	s.inflight = false
	if err == nil {
		s.cached = rate
		s.hasCache = true
	} else if s.hasCache {
		stale := s.cached
		stale.Stale = true
		s.mu.Unlock()
		return stale, nil
	}
	s.mu.Unlock()
	return rate, err
}

func (s *Service) fetch() (Rate, error) {
	var lastErr error
	for _, endpoint := range s.endpoints {
		rate, date, err := s.fetchOne(endpoint)
		if err != nil {
			lastErr = err
			continue
		}
		return Rate{
			Base:      "USD",
			Quote:     "BDT",
			Rate:      rate,
			Date:      date,
			FetchedAt: time.Now(),
		}, nil
	}
	if lastErr == nil {
		lastErr = errors.New("no exchange rate endpoints configured")
	}
	return Rate{}, lastErr
}

func (s *Service) fetchOne(endpoint string) (float64, string, error) {
	resp, err := s.client.Get(endpoint)
	if err != nil {
		return 0, "", fmt.Errorf("request %s: %w", endpoint, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return 0, "", fmt.Errorf("request %s: status %d", endpoint, resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
	if err != nil {
		return 0, "", fmt.Errorf("read %s: %w", endpoint, err)
	}
	return parseRate(body)
}

func parseRate(body []byte) (float64, string, error) {
	var flat struct {
		Date  string             `json:"date"`
		Rate  float64            `json:"rate"`
		USD   map[string]float64 `json:"usd"`
		Rates map[string]float64 `json:"rates"`
	}
	if err := json.Unmarshal(body, &flat); err != nil {
		return 0, "", fmt.Errorf("parse rate: %w", err)
	}
	if flat.Rate > 0 {
		return flat.Rate, flat.Date, nil
	}
	if v := flat.USD["bdt"]; v > 0 {
		return v, flat.Date, nil
	}
	if v := flat.Rates["BDT"]; v > 0 {
		return v, flat.Date, nil
	}
	return 0, "", errors.New("BDT rate missing or invalid")
}

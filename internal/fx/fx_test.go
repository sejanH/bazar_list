package fx_test

import (
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/sejan/bazarlist/internal/fx"
)

func TestGetUSDBDTCachesAndMarksStale(t *testing.T) {
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"date":"2026-12-15","base":"USD","quote":"BDT","rate":124.78}`))
	}))
	defer server.Close()

	service := fx.NewServiceWithEndpoints(server.Client(), time.Hour, []string{server.URL})
	rate, err := service.GetUSDBDT()
	if err != nil {
		t.Fatalf("first fetch: %v", err)
	}
	if rate.Rate != 124.78 || rate.Date != "2026-12-15" || rate.Stale {
		t.Fatalf("unexpected rate: %+v", rate)
	}

	rate, err = service.GetUSDBDT()
	if err != nil || rate.Rate != 124.78 {
		t.Fatalf("cached fetch: %+v, %v", rate, err)
	}
	if calls.Load() != 1 {
		t.Fatalf("expected 1 upstream call, got %d", calls.Load())
	}
}

func TestGetUSDBDTFallsBackToStaleOnFailure(t *testing.T) {
	var failing atomic.Bool
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if failing.Load() {
			http.Error(w, "down", http.StatusServiceUnavailable)
			return
		}
		w.Write([]byte(`{"date":"2026-12-15","usd":{"bdt":124.79}}`))
	}))
	defer server.Close()

	service := fx.NewServiceWithEndpoints(server.Client(), 0, []string{server.URL})
	if _, err := service.GetUSDBDT(); err != nil {
		t.Fatalf("first fetch: %v", err)
	}
	failing.Store(true)
	rate, err := service.GetUSDBDT()
	if err != nil {
		t.Fatalf("stale fetch should not error: %v", err)
	}
	if rate.Rate != 124.79 || !rate.Stale {
		t.Fatalf("expected stale cached rate, got %+v", rate)
	}
}

func TestGetUSDBDTTryingNextEndpoint(t *testing.T) {
	bad := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "down", http.StatusServiceUnavailable)
	}))
	defer bad.Close()
	good := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"date":"2026-12-14","usd":{"bdt":124.5}}`))
	}))
	defer good.Close()

	service := fx.NewServiceWithEndpoints(good.Client(), time.Hour, []string{bad.URL, good.URL})
	rate, err := service.GetUSDBDT()
	if err != nil || rate.Rate != 124.5 {
		t.Fatalf("fallback failed: %+v, %v", rate, err)
	}
}

func TestGetUSDBDTWithoutAnyRate(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"date":"2026-12-15","usd":{"eur":0.9}}`))
	}))
	defer server.Close()

	service := fx.NewServiceWithEndpoints(server.Client(), time.Hour, []string{server.URL})
	if _, err := service.GetUSDBDT(); err == nil {
		t.Fatal("expected error when no BDT rate is available")
	}
}

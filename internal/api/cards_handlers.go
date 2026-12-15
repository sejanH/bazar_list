package api

import (
	"encoding/json"
	"net/http"
	"strings"

	"github.com/gorilla/mux"
	"github.com/sejan/bazarlist/internal/fx"
	"github.com/sejan/bazarlist/internal/models"
	"github.com/sejan/bazarlist/internal/storage"
)

type CardHandler struct {
	storage *storage.MySQLStorage
}

func NewCardHandler(store *storage.MySQLStorage) *CardHandler {
	return &CardHandler{storage: store}
}

func digitsOnly(value string) string {
	var digits strings.Builder
	for _, r := range value {
		if r >= '0' && r <= '9' {
			digits.WriteRune(r)
		}
	}
	return digits.String()
}

func normalizeMasked(value string, length int) (string, bool) {
	digits := digitsOnly(value)
	if digits == "" {
		return "", true
	}
	if len(digits) != length {
		return "", false
	}
	return digits, true
}

func normalizeBrand(brand string) (string, bool) {
	switch brand {
	case "", models.CardBrandOther:
		return models.CardBrandOther, true
	case models.CardBrandVisa, models.CardBrandMastercard, models.CardBrandAmex:
		return brand, true
	default:
		return "", false
	}
}

func parseCardFields(req *models.PaymentCardRequest) (prefix3, last4, brand string, ok bool) {
	prefix3, ok = normalizeMasked(req.Prefix3, 3)
	if !ok {
		return "", "", "", false
	}
	last4, ok = normalizeMasked(req.Last4, 4)
	if !ok {
		return "", "", "", false
	}
	brand, ok = normalizeBrand(req.Brand)
	return prefix3, last4, brand, ok
}

func (h *CardHandler) GetCards(w http.ResponseWriter, r *http.Request) {
	userID := GetUserID(r)
	if userID == 0 {
		respondError(w, http.StatusUnauthorized, "Unauthorized")
		return
	}
	cards, err := h.storage.GetCardsByUserID(userID)
	if err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to fetch cards")
		return
	}
	if cards == nil {
		cards = []models.PaymentCard{}
	}
	respondJSON(w, http.StatusOK, cards)
}

func (h *CardHandler) CreateCard(w http.ResponseWriter, r *http.Request) {
	userID := GetUserID(r)
	if userID == 0 {
		respondError(w, http.StatusUnauthorized, "Unauthorized")
		return
	}
	var req models.PaymentCardRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request body")
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" {
		respondError(w, http.StatusBadRequest, "Card name is required")
		return
	}
	prefix3, last4, brand, ok := parseCardFields(&req)
	if !ok {
		respondError(w, http.StatusBadRequest, "Card number must be stored as 3 leading and 4 trailing digits with a valid brand")
		return
	}
	card := &models.PaymentCard{
		UserID:  userID,
		Name:    req.Name,
		Prefix3: prefix3,
		Last4:   last4,
		Brand:   brand,
	}
	if err := h.storage.CreateCard(card); err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to create card")
		return
	}
	respondJSON(w, http.StatusCreated, card)
}

func (h *CardHandler) UpdateCard(w http.ResponseWriter, r *http.Request) {
	userID := GetUserID(r)
	if userID == 0 {
		respondError(w, http.StatusUnauthorized, "Unauthorized")
		return
	}
	cardID, err := parseID(mux.Vars(r)["id"])
	if err != nil {
		respondError(w, http.StatusBadRequest, "Invalid card ID")
		return
	}
	card, err := h.storage.GetCardByID(cardID)
	if err != nil {
		respondError(w, http.StatusNotFound, "Card not found")
		return
	}
	if card.UserID != userID {
		respondError(w, http.StatusForbidden, "Access denied")
		return
	}
	var req models.PaymentCardRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request body")
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" {
		respondError(w, http.StatusBadRequest, "Card name is required")
		return
	}
	prefix3, last4, brand, ok := parseCardFields(&req)
	if !ok {
		respondError(w, http.StatusBadRequest, "Card number must be stored as 3 leading and 4 trailing digits with a valid brand")
		return
	}
	card.Name = req.Name
	if prefix3 != "" {
		card.Prefix3 = prefix3
	}
	if last4 != "" {
		card.Last4 = last4
	}
	if req.Brand != "" {
		card.Brand = brand
	}
	if err := h.storage.UpdateCard(card); err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to update card")
		return
	}
	respondJSON(w, http.StatusOK, card)
}

func (h *CardHandler) DeleteCard(w http.ResponseWriter, r *http.Request) {
	userID := GetUserID(r)
	if userID == 0 {
		respondError(w, http.StatusUnauthorized, "Unauthorized")
		return
	}
	cardID, err := parseID(mux.Vars(r)["id"])
	if err != nil {
		respondError(w, http.StatusBadRequest, "Invalid card ID")
		return
	}
	card, err := h.storage.GetCardByID(cardID)
	if err != nil {
		respondError(w, http.StatusNotFound, "Card not found")
		return
	}
	if card.UserID != userID {
		respondError(w, http.StatusForbidden, "Access denied")
		return
	}
	if err := h.storage.DeleteCard(cardID); err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to delete card")
		return
	}
	respondJSON(w, http.StatusOK, map[string]string{"message": "Card deleted"})
}

type FxHandler struct {
	service *fx.Service
}

func NewFxHandler(service *fx.Service) *FxHandler {
	return &FxHandler{service: service}
}

func (h *FxHandler) GetUSDBDT(w http.ResponseWriter, r *http.Request) {
	rate, err := h.service.GetUSDBDT()
	if err != nil {
		respondError(w, http.StatusServiceUnavailable, "Exchange rate unavailable")
		return
	}
	respondJSON(w, http.StatusOK, rate)
}

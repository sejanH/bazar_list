package api_test

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"testing"

	"github.com/sejan/bazarlist/internal/models"
)

func TestCardCRUDAndOwnership(t *testing.T) {
	env := setupTestEnvironment(t)

	created := env.makeRequest(http.MethodPost, "/api/cards", map[string]any{
		"name": "Visa", "prefix3": "411", "last4": "4242", "brand": "visa",
		"number": "4111111111114242",
	}, env.user1.ID)
	if created.Code != http.StatusCreated {
		t.Fatalf("create card: got %d, body %s", created.Code, created.Body.String())
	}
	if strings.Contains(created.Body.String(), "4111111111114242") {
		t.Fatal("full card number must never be returned")
	}
	var card models.PaymentCard
	if err := json.Unmarshal(created.Body.Bytes(), &card); err != nil {
		t.Fatalf("decode card: %v", err)
	}
	if card.UserID != env.user1.ID || card.Last4 != "4242" ||
		card.Prefix3 != "411" || card.Brand != models.CardBrandVisa {
		t.Fatalf("unexpected card: %+v", card)
	}

	list := env.makeRequest(http.MethodGet, "/api/cards", nil, env.user1.ID)
	var mine []models.PaymentCard
	json.Unmarshal(list.Body.Bytes(), &mine)
	if len(mine) != 1 {
		t.Fatalf("owner should see 1 card, got %d", len(mine))
	}

	otherList := env.makeRequest(http.MethodGet, "/api/cards", nil, env.user2.ID)
	var theirs []models.PaymentCard
	json.Unmarshal(otherList.Body.Bytes(), &theirs)
	if len(theirs) != 0 {
		t.Fatalf("other user should see 0 cards, got %d", len(theirs))
	}

	foreignUpdate := env.makeRequest(http.MethodPut, "/api/cards/"+itoa(card.ID), map[string]any{
		"name": "Stolen",
	}, env.user2.ID)
	if foreignUpdate.Code != http.StatusForbidden {
		t.Fatalf("foreign update: got %d, want 403", foreignUpdate.Code)
	}

	update := env.makeRequest(http.MethodPut, "/api/cards/"+itoa(card.ID), map[string]any{
		"name": "Visa Daily", "last4": "4242",
	}, env.user1.ID)
	if update.Code != http.StatusOK {
		t.Fatalf("update card: got %d, body %s", update.Code, update.Body.String())
	}
	var updated models.PaymentCard
	json.Unmarshal(update.Body.Bytes(), &updated)
	if updated.Name != "Visa Daily" ||
		updated.Prefix3 != "411" || updated.Brand != models.CardBrandVisa {
		t.Fatalf("unexpected updated card: %+v", updated)
	}
}

func TestCardNumberValidation(t *testing.T) {
	env := setupTestEnvironment(t)

	invalid := env.makeRequest(http.MethodPost, "/api/cards", map[string]any{
		"name": "Bad", "prefix3": "4111", "last4": "42", "brand": "visa",
	}, env.user1.ID)
	if invalid.Code != http.StatusBadRequest {
		t.Fatalf("invalid masked digits: got %d, want 400", invalid.Code)
	}

	unknownBrand := env.makeRequest(http.MethodPost, "/api/cards", map[string]any{
		"name": "Bad", "prefix3": "411", "last4": "4242", "brand": "madeup",
	}, env.user1.ID)
	if unknownBrand.Code != http.StatusBadRequest {
		t.Fatalf("unknown brand: got %d, want 400", unknownBrand.Code)
	}
}

func TestAttachAndDetachListCard(t *testing.T) {
	env := setupTestEnvironment(t)

	created := env.makeRequest(http.MethodPost, "/api/cards", map[string]any{
		"name": "Cash Card",
	}, env.user1.ID)
	var card models.PaymentCard
	json.Unmarshal(created.Body.Bytes(), &card)

	url := "/api/lists/" + itoa(env.list1.ID) + "/card"
	foreign := env.makeRequest(http.MethodPut, url, map[string]any{"card_id": card.ID}, env.user2.ID)
	if foreign.Code != http.StatusForbidden {
		t.Fatalf("foreign attach: got %d, want 403", foreign.Code)
	}

	badCurrency := env.makeRequest(http.MethodPut, url, map[string]any{"card_id": card.ID, "currency": "EUR"}, env.user1.ID)
	if badCurrency.Code != http.StatusBadRequest {
		t.Fatalf("invalid attach currency: got %d, want 400", badCurrency.Code)
	}

	attached := env.makeRequest(http.MethodPut, url, map[string]any{"card_id": card.ID, "currency": "USD"}, env.user1.ID)
	if attached.Code != http.StatusOK {
		t.Fatalf("attach card: got %d, body %s", attached.Code, attached.Body.String())
	}
	var list models.ShoppingList
	json.Unmarshal(attached.Body.Bytes(), &list)
	if list.CardID == nil || *list.CardID != card.ID || list.Currency != models.CurrencyUSD {
		t.Fatalf("list not attached in USD: %+v", list)
	}

	detached := env.makeRequest(http.MethodPut, url, map[string]any{"card_id": 0, "currency": "BDT"}, env.user1.ID)
	if detached.Code != http.StatusOK {
		t.Fatalf("detach card: got %d, body %s", detached.Code, detached.Body.String())
	}
	json.Unmarshal(detached.Body.Bytes(), &list)
	if list.CardID != nil || list.Currency != models.CurrencyBDT {
		t.Fatalf("list not detached to BDT: %+v", list)
	}
}

func TestDeleteCardResetsAttachedLists(t *testing.T) {
	env := setupTestEnvironment(t)

	created := env.makeRequest(http.MethodPost, "/api/cards", map[string]any{
		"name": "Dollar Card",
	}, env.user1.ID)
	var card models.PaymentCard
	json.Unmarshal(created.Body.Bytes(), &card)

	attached := env.makeRequest(http.MethodPut, "/api/lists/"+itoa(env.list1.ID)+"/card",
		map[string]any{"card_id": card.ID, "currency": "USD"}, env.user1.ID)
	if attached.Code != http.StatusOK {
		t.Fatalf("attach card: got %d", attached.Code)
	}

	deleted := env.makeRequest(http.MethodDelete, "/api/cards/"+itoa(card.ID), nil, env.user1.ID)
	if deleted.Code != http.StatusOK {
		t.Fatalf("delete card: got %d, body %s", deleted.Code, deleted.Body.String())
	}

	var list models.ShoppingList
	if err := env.db.First(&list, env.list1.ID).Error; err != nil {
		t.Fatalf("reload list: %v", err)
	}
	if list.CardID != nil || list.Currency != models.CurrencyBDT {
		t.Fatalf("list should fall back to BDT: %+v", list)
	}
}

func itoa(id uint) string {
	if id == 0 {
		return "0"
	}
	return strconv.FormatUint(uint64(id), 10)
}

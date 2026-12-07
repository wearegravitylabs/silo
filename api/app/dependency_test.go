package app

import (
	"context"
	"testing"

	"github.com/google/uuid"
)

func TestActiveFilterDefaultsToEveryPortfolio(t *testing.T) {
	if !(Dependency{}).ActiveFilter()(context.Background(), uuid.New()) {
		t.Fatal("with no PortfolioActive, every portfolio is active")
	}
}

func TestActiveFilterAsksOncePerPortfolio(t *testing.T) {
	calls := 0
	inactive := uuid.New()
	dp := Dependency{PortfolioActive: func(_ context.Context, id uuid.UUID) bool {
		calls++
		return id != inactive
	}}
	active := dp.ActiveFilter()
	other := uuid.New()
	for i := 0; i < 3; i++ {
		if active(context.Background(), inactive) || !active(context.Background(), other) {
			t.Fatal("wrong answer")
		}
	}
	if calls != 2 {
		t.Fatalf("asked %d times, want 2", calls)
	}
}

package debt

import (
	"context"

	"github.com/google/uuid"

	"github.com/wearegravitylabs/silo/api/app"
	"github.com/wearegravitylabs/silo/api/app/activity"
	"github.com/wearegravitylabs/silo/api/model"
	"github.com/wearegravitylabs/silo/api/store"
)

// recorded adds debts being added and removed to the activity feed.
type recorded struct {
	Debt
	feed  store.ActivityDatabase
	debts store.DebtDatabase
}

func withActivity(inner Debt, dp app.Dependency) Debt {
	return &recorded{Debt: inner, feed: dp.ActivityStore, debts: dp.DebtStore}
}

func (r *recorded) Create(ctx context.Context, portfolioID uuid.UUID, req model.CreateDebtRequest) (model.Debt, error) {
	d, err := r.Debt.Create(ctx, portfolioID, req)
	if err == nil {
		activity.Record(ctx, r.feed, d.PortfolioID, model.ActivityDebtCreated, model.SectionDebts,
			model.JSONB{"debt_id": d.ID.String(), "name": d.Name})
	}
	return d, err
}

func (r *recorded) Delete(ctx context.Context, id uuid.UUID) error {
	before, beforeErr := r.debts.GetDebtByID(ctx, id)
	err := r.Debt.Delete(ctx, id)
	if err == nil && beforeErr == nil {
		activity.Record(ctx, r.feed, before.PortfolioID, model.ActivityDebtDeleted, model.SectionDebts,
			model.JSONB{"debt_id": before.ID.String(), "name": before.Name})
	}
	return err
}

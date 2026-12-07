package note

import (
	"context"

	"github.com/google/uuid"

	"github.com/wearegravitylabs/silo/api/app"
	"github.com/wearegravitylabs/silo/api/app/activity"
	"github.com/wearegravitylabs/silo/api/model"
	"github.com/wearegravitylabs/silo/api/store"
)

// recorded adds new notes to the activity feed (the title, not the text).
type recorded struct {
	Note
	feed   store.ActivityDatabase
	assets store.AssetDatabase
	debts  store.DebtDatabase
}

func withActivity(inner Note, dp app.Dependency) Note {
	return &recorded{Note: inner, feed: dp.ActivityStore, assets: dp.AssetStore, debts: dp.DebtStore}
}

func (r *recorded) AddToAsset(ctx context.Context, assetID, callerID uuid.UUID, portfolioID uuid.UUID, req model.CreateNoteRequest) (model.AssetNote, error) {
	n, err := r.Note.AddToAsset(ctx, assetID, callerID, portfolioID, req)
	if err == nil {
		if a, aerr := r.assets.GetAssetByID(ctx, assetID); aerr == nil {
			activity.Record(ctx, r.feed, a.PortfolioID, model.ActivityNoteAdded, model.SectionAssets,
				model.JSONB{"asset_id": a.ID.String(), "name": a.Name, "title": req.Title})
		}
	}
	return n, err
}

func (r *recorded) AddToDebt(ctx context.Context, debtID, callerID uuid.UUID, portfolioID uuid.UUID, req model.CreateNoteRequest) (model.AssetNote, error) {
	n, err := r.Note.AddToDebt(ctx, debtID, callerID, portfolioID, req)
	if err == nil {
		if d, derr := r.debts.GetDebtByID(ctx, debtID); derr == nil {
			activity.Record(ctx, r.feed, d.PortfolioID, model.ActivityNoteAdded, model.SectionDebts,
				model.JSONB{"debt_id": d.ID.String(), "name": d.Name, "title": req.Title})
		}
	}
	return n, err
}

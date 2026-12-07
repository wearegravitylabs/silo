package asset

import (
	"context"

	"github.com/google/uuid"

	"github.com/wearegravitylabs/silo/api/app"
	"github.com/wearegravitylabs/silo/api/app/activity"
	"github.com/wearegravitylabs/silo/api/model"
	"github.com/wearegravitylabs/silo/api/store"
)

// recorded adds each change people make to the portfolio's activity feed.
// Scheduled jobs write through the stores, not this service, so they don't
// fill the feed.
type recorded struct {
	Asset
	feed   store.ActivityDatabase
	assets store.AssetDatabase
}

func withActivity(inner Asset, dp app.Dependency) Asset {
	return &recorded{Asset: inner, feed: dp.ActivityStore, assets: dp.AssetStore}
}

func (r *recorded) record(ctx context.Context, a model.Asset, kind model.ActivityType, extra model.JSONB) {
	data := model.JSONB{"asset_id": a.ID.String(), "name": a.Name}
	for k, v := range extra {
		data[k] = v
	}
	activity.Record(ctx, r.feed, a.PortfolioID, kind, model.SectionAssets, data)
}

func (r *recorded) Create(ctx context.Context, portfolioID, callerID uuid.UUID, req model.CreateAssetRequest) (model.Asset, error) {
	a, err := r.Asset.Create(ctx, portfolioID, callerID, req)
	if err == nil {
		r.record(ctx, a, model.ActivityAssetCreated, model.JSONB{"asset_type": a.AssetType})
	}
	return a, err
}

func (r *recorded) Update(ctx context.Context, id, callerID uuid.UUID, req model.UpdateAssetRequest) (model.Asset, error) {
	before, beforeErr := r.assets.GetAssetByID(ctx, id)
	a, err := r.Asset.Update(ctx, id, callerID, req)
	// Renames and folder moves don't make the feed; a new value does.
	if err == nil && beforeErr == nil && a.CurrentPrice != before.CurrentPrice {
		r.record(ctx, a, model.ActivityAssetRevalued, model.JSONB{
			"currency": a.Currency, "old_price": before.CurrentPrice, "new_price": a.CurrentPrice,
		})
	}
	return a, err
}

func (r *recorded) Delete(ctx context.Context, id, callerID uuid.UUID) error {
	before, beforeErr := r.assets.GetAssetByID(ctx, id)
	err := r.Asset.Delete(ctx, id, callerID)
	if err == nil && beforeErr == nil {
		r.record(ctx, before, model.ActivityAssetDeleted, nil)
	}
	return err
}

func (r *recorded) AddLot(ctx context.Context, assetID, callerID uuid.UUID, req model.CreateLotRequest) (model.AssetLot, error) {
	lot, err := r.Asset.AddLot(ctx, assetID, callerID, req)
	if err == nil {
		if a, aerr := r.assets.GetAssetByID(ctx, assetID); aerr == nil {
			r.record(ctx, a, model.ActivityLotAdded, model.JSONB{"quantity": lot.Quantity})
		}
	}
	return lot, err
}

func (r *recorded) Sell(ctx context.Context, assetID uuid.UUID, req model.SellAssetRequest) (model.SellAssetResult, error) {
	res, err := r.Asset.Sell(ctx, assetID, req)
	if err == nil {
		if a, aerr := r.assets.GetAssetByID(ctx, assetID); aerr == nil {
			r.record(ctx, a, model.ActivityAssetSold, model.JSONB{"quantity": req.Quantity})
		}
	}
	return res, err
}

func (r *recorded) AddCashFlow(ctx context.Context, assetID, callerID uuid.UUID, req model.CreateCashFlowRequest) (model.AssetCashFlow, error) {
	flow, err := r.Asset.AddCashFlow(ctx, assetID, callerID, req)
	if err == nil {
		if a, aerr := r.assets.GetAssetByID(ctx, assetID); aerr == nil {
			r.record(ctx, a, model.ActivityCashFlowAdded, model.JSONB{
				"flow_type": flow.FlowType, "category": flow.Category, "amount": flow.Amount, "currency": flow.Currency,
			})
		}
	}
	return flow, err
}

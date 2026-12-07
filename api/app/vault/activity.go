package vault

import (
	"context"
	"io"

	"github.com/google/uuid"

	"github.com/wearegravitylabs/silo/api/app"
	"github.com/wearegravitylabs/silo/api/app/activity"
	"github.com/wearegravitylabs/silo/api/model"
	"github.com/wearegravitylabs/silo/api/store"
)

// recorded adds files going into and out of the vault to the activity feed.
// Only the file name is recorded; the contents stay encrypted.
type recorded struct {
	Vault
	feed  store.ActivityDatabase
	vault store.VaultDatabase
}

func withActivity(inner Vault, dp app.Dependency) Vault {
	return &recorded{Vault: inner, feed: dp.ActivityStore, vault: dp.VaultStore}
}

func (r *recorded) Upload(ctx context.Context, userID, portfolioID uuid.UUID, fileName, fileType string, data io.Reader, size int64, encryption model.JSONB) (model.VaultDocument, error) {
	doc, err := r.Vault.Upload(ctx, userID, portfolioID, fileName, fileType, data, size, encryption)
	if err == nil {
		activity.Record(ctx, r.feed, portfolioID, model.ActivityVaultFileAdded, model.SectionVault,
			model.JSONB{"document_id": doc.ID.String(), "file_name": doc.FileName})
	}
	return doc, err
}

func (r *recorded) Delete(ctx context.Context, documentID uuid.UUID) error {
	before, beforeErr := r.vault.GetDocumentByID(ctx, documentID)
	err := r.Vault.Delete(ctx, documentID)
	if err == nil && beforeErr == nil {
		activity.Record(ctx, r.feed, before.PortfolioID, model.ActivityVaultFileGone, model.SectionVault,
			model.JSONB{"document_id": before.ID.String(), "file_name": before.FileName})
	}
	return err
}

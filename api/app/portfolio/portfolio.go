// Package portfolio implements portfolio management.
package portfolio

import (
	"context"
	"time"

	"github.com/google/uuid"

	"github.com/wearegravitylabs/silo/api/app"
	"github.com/wearegravitylabs/silo/api/app/confirm"
	siloErrors "github.com/wearegravitylabs/silo/api/errors"
	"github.com/wearegravitylabs/silo/api/model"
	"github.com/wearegravitylabs/silo/api/pkg/currency"
	siloLogger "github.com/wearegravitylabs/silo/api/pkg/logger"
)

//go:generate mockgen -source portfolio.go -destination ../mock/portfolio/mock_portfolio.go -package portfolio Portfolio

// Portfolio defines portfolio lifecycle and collaboration operations.
type Portfolio interface {
	// Create creates a new portfolio and registers callerID as its first owner.
	Create(ctx context.Context, callerID uuid.UUID, req model.CreatePortfolioRequest) (model.Portfolio, error)
	// GetByID fetches a portfolio. The store query is scoped to callerID.
	GetByID(ctx context.Context, id, callerID uuid.UUID) (model.Portfolio, error)
	// ListByUser returns the caller's portfolios with optional filters and pagination.
	ListByUser(ctx context.Context, callerID uuid.UUID, filter model.ListPortfoliosFilter, page model.Page) ([]model.Portfolio, model.PageInfo, error)
	// Update applies changes to a portfolio. The store query is scoped to callerID.
	Update(ctx context.Context, id, callerID uuid.UUID, req model.UpdatePortfolioRequest) (model.Portfolio, error)
	// Delete soft-deletes a portfolio. The store query is scoped to callerID.
	Delete(ctx context.Context, id, callerID uuid.UUID, code string) error
	// AddMember invites someone by email. They see the portfolio once they
	// accept (Sharing.AcceptInvite). callerID is stored as InvitedBy.
	AddMember(ctx context.Context, portfolioID, callerID uuid.UUID, req model.InviteMemberRequest) error
	// RemoveMember removes a member. Enforces the last-owner guard.
	RemoveMember(ctx context.Context, portfolioID, callerID, targetUserID uuid.UUID) error
}

type service struct{ dp app.Dependency }

// New returns a Portfolio service.
func New(dp app.Dependency) Portfolio { return &service{dp: dp} }

// Create creates a new portfolio and registers the caller as its first owner.
func (s *service) Create(ctx context.Context, callerID uuid.UUID, req model.CreatePortfolioRequest) (model.Portfolio, error) {
	log := siloLogger.FromCtx(ctx).With().
		Str(siloLogger.LogStrKeyMethod, "portfolio.Create").
		Logger()

	if !currency.IsValid(req.BaseCurrency) {
		return model.Portfolio{}, siloErrors.ErrInvalidCurrency
	}

	portfolio := model.Portfolio{
		UserID:       callerID,
		Name:         req.Name,
		Description:  req.Description,
		BaseCurrency: req.BaseCurrency,
		ImageURL:     req.ImageURL,
	}

	created, err := s.dp.PortfolioStore.CreatePortfolio(ctx, portfolio)
	if err != nil {
		log.Error().Err(err).Msg("failed to create portfolio")
		return model.Portfolio{}, err
	}

	member := model.PortfolioMember{
		PortfolioID: created.ID,
		UserID:      callerID,
		Role:        model.RoleOwner,
		Status:      model.MemberStatusActive,
		JoinedAt:    &created.CreatedAt,
		Sections:    model.AllSections,
		InvitedBy:   callerID,
	}
	if err := s.dp.PortfolioStore.AddMember(ctx, member); err != nil {
		log.Error().Err(err).Msg("failed to add owner member after portfolio creation")
		return model.Portfolio{}, err
	}

	// Increment the owner's portfolio count. Non-fatal — log on error, don't fail the create.
	if err := s.dp.UserStore.IncrementPortfolioCount(ctx, callerID); err != nil {
		log.Error().Err(err).Msg("failed to increment portfolio_count")
	}

	// Every portfolio starts with the default projection scenario. Non-fatal.
	now := time.Now().UTC()
	scenario, err := s.dp.ProjectionStore.CreateScenario(ctx, model.ProjectionScenario{
		PortfolioID: created.ID, Name: model.DefaultScenarioName, Color: model.DefaultScenarioColor,
		IsDefault: true, CreatedAt: now, UpdatedAt: now,
	})
	if err != nil {
		log.Error().Err(err).Msg("failed to create default projection scenario")
	} else {
		for _, r := range model.DefaultScenarioRules() {
			r.ScenarioID, r.CreatedAt, r.UpdatedAt = scenario.ID, now, now
			if _, err := s.dp.ProjectionStore.AddRule(ctx, r); err != nil {
				log.Error().Err(err).Msg("failed to add default projection rule")
			}
		}
	}

	// Auto-create a default "General" folder for each type. Non-fatal.
	for _, ft := range []model.FolderType{model.FolderTypeAsset, model.FolderTypeDebt} {
		// Icon is left nil deliberately: the UI renders the design's coloured
		// folder glyph for iconless folders, and only shows an emoji once a
		// user picks one.
		defaultFolder := model.Folder{
			PortfolioID: created.ID,
			FolderType:  ft,
			Name:        "General",
			Position:    0,
		}
		if _, err := s.dp.FolderStore.CreateFolder(ctx, defaultFolder); err != nil {
			log.Error().Err(err).Str("folder_type", string(ft)).Msg("failed to create default folder after portfolio creation")
		}
	}

	log.Info().Str("portfolio_id", created.ID.String()).Msg("portfolio created")
	return created, nil
}

// GetByID fetches a portfolio scoped to the caller.
func (s *service) GetByID(ctx context.Context, id, callerID uuid.UUID) (model.Portfolio, error) {
	log := siloLogger.FromCtx(ctx).With().
		Str(siloLogger.LogStrKeyMethod, "portfolio.GetByID").
		Str("portfolio_id", id.String()).
		Logger()

	p, err := s.dp.PortfolioStore.GetPortfolioByID(ctx, id, callerID)
	if err != nil {
		log.Error().Err(err).Msg("failed to fetch portfolio")
		return model.Portfolio{}, err
	}
	return p, nil
}

// ListByUser returns portfolios the caller is a member of.
func (s *service) ListByUser(ctx context.Context, callerID uuid.UUID, filter model.ListPortfoliosFilter, page model.Page) ([]model.Portfolio, model.PageInfo, error) {
	log := siloLogger.FromCtx(ctx).With().
		Str(siloLogger.LogStrKeyMethod, "portfolio.ListByUser").
		Logger()

	portfolios, pageInfo, err := s.dp.PortfolioStore.ListPortfoliosFiltered(ctx, callerID, filter, page)
	if err != nil {
		log.Error().Err(err).Msg("failed to list portfolios")
		return nil, model.PageInfo{}, err
	}
	return portfolios, pageInfo, nil
}

// Update applies changes to a portfolio, scoped to the caller.
func (s *service) Update(ctx context.Context, id, callerID uuid.UUID, req model.UpdatePortfolioRequest) (model.Portfolio, error) {
	log := siloLogger.FromCtx(ctx).With().
		Str(siloLogger.LogStrKeyMethod, "portfolio.Update").
		Logger()

	portfolio, err := s.dp.PortfolioStore.GetPortfolioByID(ctx, id, callerID)
	if err != nil {
		log.Error().Err(err).Str("portfolio_id", id.String()).Msg("failed to fetch portfolio for update")
		return model.Portfolio{}, err
	}

	if req.Name != nil {
		portfolio.Name = *req.Name
	}
	if req.Description != nil {
		portfolio.Description = *req.Description
	}
	if req.BaseCurrency != nil {
		if !currency.IsValid(*req.BaseCurrency) {
			return model.Portfolio{}, siloErrors.ErrInvalidCurrency
		}
		portfolio.BaseCurrency = *req.BaseCurrency
	}
	if req.ImageURL.Set {
		portfolio.ImageURL = req.ImageURL.Value
	}

	updated, err := s.dp.PortfolioStore.UpdatePortfolio(ctx, portfolio)
	if err != nil {
		log.Error().Err(err).Msg("failed to update portfolio")
		return model.Portfolio{}, err
	}
	return updated, nil
}

// Delete soft-deletes a portfolio, scoped to the caller.
func (s *service) Delete(ctx context.Context, id, callerID uuid.UUID, code string) error {
	log := siloLogger.FromCtx(ctx).With().
		Str(siloLogger.LogStrKeyMethod, "portfolio.Delete").
		Logger()

	// Verify caller is a member before deleting (store-level check).
	if _, err := s.dp.PortfolioStore.GetPortfolioByID(ctx, id, callerID); err != nil {
		return err
	}
	if err := confirm.Check(ctx, s.dp, callerID, model.PurposeDeletePortfolio, &id, code); err != nil {
		return err
	}
	if err := s.dp.PortfolioStore.SoftDeletePortfolio(ctx, id); err != nil {
		return err
	}

	// Decrement the owner's portfolio count. Non-fatal.
	if err := s.dp.UserStore.DecrementPortfolioCount(ctx, callerID); err != nil {
		log.Error().Err(err).Msg("failed to decrement portfolio_count")
	}
	return nil
}

// AddMember invites a user (by email) to the portfolio. callerID is stored as InvitedBy.
func (s *service) AddMember(ctx context.Context, portfolioID, callerID uuid.UUID, req model.InviteMemberRequest) error {
	log := siloLogger.FromCtx(ctx).With().
		Str(siloLogger.LogStrKeyMethod, "portfolio.AddMember").
		Logger()

	// Someone without an account gets one now (the same as their first
	// sign-in would make); they finish signing up when they open the invite.
	invitee, err := s.dp.UserStore.UpsertUserByEmail(ctx, req.Email)
	if err != nil {
		return err
	}
	sections := model.DefaultMemberSections
	if req.Sections != nil {
		if !req.Sections.Valid() {
			return siloErrors.ErrInvalidRequest
		}
		sections = *req.Sections
	}

	member := model.PortfolioMember{
		PortfolioID:  portfolioID,
		UserID:       invitee.ID,
		Role:         req.Role,
		Status:       model.MemberStatusInvited,
		InvitedBy:    callerID,
		InvitedEmail: &req.Email,
		Sections:     sections,
		CreatedAt:    time.Now().UTC(),
	}
	if err := s.dp.PortfolioStore.AddMember(ctx, member); err != nil {
		return err
	}
	// The invite stands even if the email fails; the owner can resend it.
	_ = s.sendInvite(ctx, portfolioID, callerID, member)
	s.recordMember(ctx, portfolioID, invitee.ID, model.ActivityMemberInvited, model.JSONB{"role": req.Role})

	log.Info().
		Str("portfolio_id", portfolioID.String()).
		Str("invitee_id", invitee.ID.String()).
		Msg("member added")
	return nil
}

// RemoveMember removes a member. Business-logic guard: cannot remove the last owner.
func (s *service) RemoveMember(ctx context.Context, portfolioID, callerID, targetUserID uuid.UUID) error {
	// Verify the portfolio is accessible by the caller.
	if _, err := s.dp.PortfolioStore.GetPortfolioByID(ctx, portfolioID, callerID); err != nil {
		return err
	}

	target, err := s.dp.PortfolioStore.GetMember(ctx, portfolioID, targetUserID)
	if err != nil {
		return siloErrors.ErrPortfolioNotFound
	}

	if target.Role == model.RoleOwner {
		ownerCount, err := s.dp.PortfolioStore.CountOwners(ctx, portfolioID)
		if err != nil {
			return siloErrors.ErrGenericErr
		}
		if ownerCount <= 1 {
			return siloErrors.ErrLastOwner
		}
	}

	if err := s.dp.PortfolioStore.RemoveMember(ctx, portfolioID, targetUserID); err != nil {
		return err
	}
	s.recordMember(ctx, portfolioID, targetUserID, model.ActivityMemberRemoved, nil)
	return nil
}

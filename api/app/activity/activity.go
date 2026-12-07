// Package activity records what happens in a portfolio and serves the feed.
//
// Services call Record after a change succeeds. Recording is best-effort: a
// failure is logged and never undoes or fails the change itself.
package activity

import (
	"context"

	"github.com/google/uuid"

	"github.com/wearegravitylabs/silo/api/app"
	siloErrors "github.com/wearegravitylabs/silo/api/errors"
	"github.com/wearegravitylabs/silo/api/model"
	"github.com/wearegravitylabs/silo/api/pkg/contexts"
	siloLogger "github.com/wearegravitylabs/silo/api/pkg/logger"
	"github.com/wearegravitylabs/silo/api/store"
)

type sourceKey struct{}

// WithSource marks the changes made with ctx as coming from source. silo-cloud
// uses it when the user approves a change the AI proposed, so the feed can say
// "via Silo AI".
func WithSource(ctx context.Context, source model.ActivitySource) context.Context {
	return context.WithValue(ctx, sourceKey{}, source)
}

// Record adds an event to a portfolio's feed. The actor is the signed-in user
// on ctx; with none (a scheduled job) the event is the system's.
func Record(ctx context.Context, db store.ActivityDatabase, portfolioID uuid.UUID, kind model.ActivityType, section string, data model.JSONB) {
	if db == nil || portfolioID == uuid.Nil {
		return
	}
	e := &model.ActivityEvent{
		PortfolioID: portfolioID,
		Source:      model.ActivitySourceSystem,
		EventType:   kind,
		Section:     section,
		Data:        data,
	}
	if id, ok := ctx.Value(contexts.ContextKeyUserID).(uuid.UUID); ok && id != uuid.Nil {
		e.ActorID = &id
		e.Source = model.ActivitySourceUser
	}
	if src, ok := ctx.Value(sourceKey{}).(model.ActivitySource); ok && src != "" {
		e.Source = src
	}
	// The change has already happened: record it even if the request that made
	// it has just been cancelled.
	if err := db.Add(context.WithoutCancel(ctx), e); err != nil {
		log := siloLogger.FromCtx(ctx)
		log.Warn().Err(err).Str("event", string(kind)).Msg("failed to record activity")
	}
}

// Activity serves a portfolio's feed.
type Activity interface {
	// List returns the feed as callerID may see it: everything for an owner;
	// for other members, events in the sections they can open plus who joined
	// and left.
	List(ctx context.Context, portfolioID, callerID uuid.UUID, q model.ActivityQuery) (model.ActivityPage, error)
}

type service struct{ dp app.Dependency }

// New returns an Activity.
func New(dp app.Dependency) Activity { return &service{dp: dp} }

// feedSections are the sections events are filed under.
var feedSections = []string{model.SectionAssets, model.SectionDebts, model.SectionVault, model.SectionMembers}

func (s *service) List(ctx context.Context, portfolioID, callerID uuid.UUID, q model.ActivityQuery) (model.ActivityPage, error) {
	member, err := s.dp.PortfolioStore.GetMember(ctx, portfolioID, callerID)
	if err != nil {
		return model.ActivityPage{}, siloErrors.ErrNotFound
	}

	limit := q.Limit
	if limit <= 0 {
		limit = 20
	}
	if limit > 100 {
		limit = 100
	}

	var before *uuid.UUID
	if q.Before != "" {
		id, err := uuid.Parse(q.Before)
		if err != nil {
			return model.ActivityPage{}, siloErrors.ErrInvalidRequest
		}
		before = &id
	}

	// nil means "every section".
	var sections []string
	if member.Role != model.RoleOwner {
		sections = []string{model.SectionMembers}
		for _, sec := range feedSections {
			if member.Sections.Has(sec) {
				sections = append(sections, sec)
			}
		}
	}
	if q.Section != "" {
		known := false
		for _, sec := range feedSections {
			known = known || sec == q.Section
		}
		if !known {
			return model.ActivityPage{}, siloErrors.ErrInvalidRequest
		}
		if sections == nil || contains(sections, q.Section) {
			sections = []string{q.Section}
		} else {
			sections = []string{}
		}
	}

	// One extra row says whether there is an older page.
	events, err := s.dp.ActivityStore.List(ctx, portfolioID, sections, before, limit+1)
	if err != nil {
		return model.ActivityPage{}, err
	}
	page := model.ActivityPage{Events: events}
	if len(events) > limit {
		page.Events = events[:limit]
		next := page.Events[limit-1].ID.String()
		page.NextCursor = &next
	}
	if page.Events == nil {
		page.Events = []model.ActivityEvent{}
	}
	return page, nil
}

func contains(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

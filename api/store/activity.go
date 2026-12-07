package store

import (
	"context"

	"github.com/google/uuid"
	"gorm.io/gorm"

	siloErrors "github.com/wearegravitylabs/silo/api/errors"
	"github.com/wearegravitylabs/silo/api/model"
)

// ActivityDatabase persists the portfolio activity feed.
type ActivityDatabase interface {
	Add(ctx context.Context, e *model.ActivityEvent) error
	// List returns up to limit events, newest first, older than the event
	// before (when set) and only in the given sections (all when nil).
	List(ctx context.Context, portfolioID uuid.UUID, sections []string, before *uuid.UUID, limit int) ([]model.ActivityEvent, error)
}

type activityStore struct{ storage *Store }

// NewActivityStore returns an ActivityDatabase backed by the given Store.
func NewActivityStore(s *Store) ActivityDatabase { return &activityStore{storage: s} }

func (a *activityStore) Add(ctx context.Context, e *model.ActivityEvent) error {
	if e.Data == nil {
		e.Data = model.JSONB{}
	}
	return a.storage.DB.WithContext(ctx).Create(e).Error
}

func (a *activityStore) List(
	ctx context.Context,
	portfolioID uuid.UUID,
	sections []string,
	before *uuid.UUID,
	limit int,
) ([]model.ActivityEvent, error) {
	q := a.storage.DB.WithContext(ctx).
		Where("portfolio_id = ?", portfolioID)
	if sections != nil {
		if len(sections) == 0 {
			return []model.ActivityEvent{}, nil
		}
		q = q.Where("section IN ?", sections)
	}
	if before != nil {
		var cursor model.ActivityEvent
		err := a.storage.DB.WithContext(ctx).
			Select("created_at", "id").
			Where("id = ? AND portfolio_id = ?", *before, portfolioID).
			First(&cursor).Error
		if err == gorm.ErrRecordNotFound {
			return nil, siloErrors.ErrInvalidRequest
		}
		if err != nil {
			return nil, err
		}
		q = q.Where("(created_at, id) < (?, ?)", cursor.CreatedAt, cursor.ID)
	}

	var events []model.ActivityEvent
	err := q.Order("created_at DESC, id DESC").Limit(limit).Find(&events).Error
	if err != nil {
		return nil, err
	}

	// Who did each one, in one query.
	ids := map[uuid.UUID]bool{}
	for _, e := range events {
		if e.ActorID != nil {
			ids[*e.ActorID] = true
		}
	}
	if len(ids) > 0 {
		list := make([]uuid.UUID, 0, len(ids))
		for id := range ids {
			list = append(list, id)
		}
		var users []model.User
		if err := a.storage.DB.WithContext(ctx).
			Select("id", "first_name", "last_name", "avatar_url").
			Where("id IN ? AND deleted_at IS NULL", list).
			Find(&users).Error; err != nil {
			return nil, err
		}
		byID := make(map[uuid.UUID]*model.ActivityActor, len(users))
		for _, u := range users {
			byID[u.ID] = &model.ActivityActor{ID: u.ID, FirstName: u.FirstName, LastName: u.LastName, AvatarURL: u.AvatarURL}
		}
		for i := range events {
			if events[i].ActorID != nil {
				events[i].Actor = byID[*events[i].ActorID]
			}
		}
	}
	return events, nil
}

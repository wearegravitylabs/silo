package activity

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/wearegravitylabs/silo/api/app"
	"github.com/wearegravitylabs/silo/api/model"
	"github.com/wearegravitylabs/silo/api/pkg/contexts"
	"github.com/wearegravitylabs/silo/api/store"
)

// fakeFeed records what it is asked; the embedded interface panics on
// anything else.
type fakeFeed struct {
	store.ActivityDatabase
	added    []*model.ActivityEvent
	sections []string
	before   *uuid.UUID
	limit    int
	rows     []model.ActivityEvent
	addErr   error
}

func (f *fakeFeed) Add(_ context.Context, e *model.ActivityEvent) error {
	f.added = append(f.added, e)
	return f.addErr
}

func (f *fakeFeed) List(_ context.Context, _ uuid.UUID, sections []string, before *uuid.UUID, limit int) ([]model.ActivityEvent, error) {
	f.sections, f.before, f.limit = sections, before, limit
	if len(f.rows) > limit {
		return f.rows[:limit], nil
	}
	return f.rows, nil
}

type fakePortfolios struct {
	store.PortfolioDatabase
	member model.PortfolioMember
	err    error
}

func (f fakePortfolios) GetMember(context.Context, uuid.UUID, uuid.UUID) (model.PortfolioMember, error) {
	return f.member, f.err
}

func newService(member model.PortfolioMember, feed *fakeFeed) Activity {
	return New(app.Dependency{PortfolioStore: fakePortfolios{member: member}, ActivityStore: feed})
}

func TestRecordCreditsTheSignedInUser(t *testing.T) {
	feed := &fakeFeed{}
	user := uuid.New()
	ctx := context.WithValue(context.Background(), contexts.ContextKeyUserID, user)

	Record(ctx, feed, uuid.New(), model.ActivityAssetCreated, model.SectionAssets, model.JSONB{"name": "Flat"})

	e := feed.added[0]
	if e.ActorID == nil || *e.ActorID != user || e.Source != model.ActivitySourceUser {
		t.Fatalf("got actor %v source %q", e.ActorID, e.Source)
	}
}

func TestRecordWithoutAUserIsTheSystems(t *testing.T) {
	feed := &fakeFeed{}
	Record(context.Background(), feed, uuid.New(), model.ActivityLotAdded, model.SectionAssets, nil)
	if e := feed.added[0]; e.ActorID != nil || e.Source != model.ActivitySourceSystem {
		t.Fatalf("got actor %v source %q", e.ActorID, e.Source)
	}
}

func TestRecordMarksChangesApprovedFromTheAI(t *testing.T) {
	feed := &fakeFeed{}
	ctx := context.WithValue(context.Background(), contexts.ContextKeyUserID, uuid.New())
	ctx = WithSource(ctx, model.ActivitySourceSiloAI)
	Record(ctx, feed, uuid.New(), model.ActivityAssetCreated, model.SectionAssets, nil)
	if e := feed.added[0]; e.Source != model.ActivitySourceSiloAI || e.ActorID == nil {
		t.Fatalf("got actor %v source %q", e.ActorID, e.Source)
	}
}

func TestRecordNeverFailsTheChange(t *testing.T) {
	feed := &fakeFeed{addErr: errors.New("db down")}
	// Must not panic or return anything: the change itself already happened.
	Record(context.Background(), feed, uuid.New(), model.ActivityAssetCreated, model.SectionAssets, nil)
	Record(context.Background(), nil, uuid.New(), model.ActivityAssetCreated, model.SectionAssets, nil)
}

func TestOwnerSeesEverySection(t *testing.T) {
	feed := &fakeFeed{}
	_, err := newService(model.PortfolioMember{Role: model.RoleOwner}, feed).
		List(context.Background(), uuid.New(), uuid.New(), model.ActivityQuery{})
	if err != nil {
		t.Fatal(err)
	}
	if feed.sections != nil {
		t.Fatalf("owner filter = %v, want none", feed.sections)
	}
}

func TestMemberSeesTheirSectionsAndWhoJoined(t *testing.T) {
	feed := &fakeFeed{}
	member := model.PortfolioMember{Role: model.RoleViewer, Sections: model.Sections{model.SectionDashboard, model.SectionAssets}}
	if _, err := newService(member, feed).List(context.Background(), uuid.New(), uuid.New(), model.ActivityQuery{}); err != nil {
		t.Fatal(err)
	}
	want := map[string]bool{model.SectionMembers: true, model.SectionAssets: true}
	if len(feed.sections) != len(want) {
		t.Fatalf("sections = %v", feed.sections)
	}
	for _, s := range feed.sections {
		if !want[s] {
			t.Fatalf("sections = %v; vault and debts must not be shown", feed.sections)
		}
	}

	// Asking for a section they can't open returns nothing rather than an error.
	_, err := newService(member, feed).List(context.Background(), uuid.New(), uuid.New(), model.ActivityQuery{Section: model.SectionVault})
	if err != nil || feed.sections == nil || len(feed.sections) != 0 {
		t.Fatalf("vault for a non-vault member: sections %v err %v", feed.sections, err)
	}
}

func TestPagesUseTheLastEventAsCursor(t *testing.T) {
	rows := make([]model.ActivityEvent, 3)
	for i := range rows {
		rows[i].ID = uuid.New()
	}
	feed := &fakeFeed{rows: rows}
	page, err := newService(model.PortfolioMember{Role: model.RoleOwner}, feed).
		List(context.Background(), uuid.New(), uuid.New(), model.ActivityQuery{Limit: 2})
	if err != nil {
		t.Fatal(err)
	}
	if feed.limit != 3 || len(page.Events) != 2 || page.NextCursor == nil || *page.NextCursor != rows[1].ID.String() {
		t.Fatalf("limit %d, %d events, cursor %v", feed.limit, len(page.Events), page.NextCursor)
	}

	// The last page has no cursor.
	feed.rows = rows[:1]
	page, _ = newService(model.PortfolioMember{Role: model.RoleOwner}, feed).
		List(context.Background(), uuid.New(), uuid.New(), model.ActivityQuery{Limit: 2})
	if page.NextCursor != nil {
		t.Fatal("want no cursor on the last page")
	}
}

func TestBadQueriesAreRejected(t *testing.T) {
	svc := newService(model.PortfolioMember{Role: model.RoleOwner}, &fakeFeed{})
	for _, q := range []model.ActivityQuery{{Before: "not-a-uuid"}, {Section: "projections"}} {
		if _, err := svc.List(context.Background(), uuid.New(), uuid.New(), q); err == nil {
			t.Errorf("query %+v: want an error", q)
		}
	}
}

func TestNonMembersGetNotFound(t *testing.T) {
	svc := New(app.Dependency{PortfolioStore: fakePortfolios{err: errors.New("no row")}, ActivityStore: &fakeFeed{}})
	if _, err := svc.List(context.Background(), uuid.New(), uuid.New(), model.ActivityQuery{}); err == nil {
		t.Fatal("want an error for a non-member")
	}
}

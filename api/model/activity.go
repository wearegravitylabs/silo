package model

import (
	"time"

	"github.com/google/uuid"
)

// ActivityType names what happened.
type ActivityType string

// Activity types. data carries the names and figures listed for each, as they
// were at the time.
const (
	ActivityAssetCreated   ActivityType = "asset_created"    // asset_id, name, asset_type
	ActivityAssetDeleted   ActivityType = "asset_deleted"    // asset_id, name
	ActivityAssetRevalued  ActivityType = "asset_revalued"   // asset_id, name, currency, old_price, new_price
	ActivityLotAdded       ActivityType = "lot_added"        // asset_id, name, quantity
	ActivityAssetSold      ActivityType = "asset_sold"       // asset_id, name, quantity
	ActivityCashFlowAdded  ActivityType = "cash_flow_added"  // asset_id, name, flow_type, category, amount, currency
	ActivityNoteAdded      ActivityType = "note_added"       // asset_id or debt_id, name
	ActivityDebtCreated    ActivityType = "debt_created"     // debt_id, name
	ActivityDebtDeleted    ActivityType = "debt_deleted"     // debt_id, name
	ActivityVaultFileAdded ActivityType = "vault_file_added" // document_id, file_name
	ActivityVaultFileGone  ActivityType = "vault_file_deleted"
	ActivityMemberInvited  ActivityType = "member_invited" // user_id, name, role
	ActivityInviteRevoked  ActivityType = "invite_revoked" // user_id, name
	ActivityMemberJoined   ActivityType = "member_joined"  // user_id, name, role
	ActivityMemberLeft     ActivityType = "member_left"    // user_id, name
	ActivityMemberRemoved  ActivityType = "member_removed" // user_id, name
)

// SectionMembers is the section of events about who is in the portfolio.
// Every member sees those, whatever sections they can open.
const SectionMembers = "members"

// ActivitySource says how a change was made.
type ActivitySource string

const (
	// ActivitySourceUser is a change the actor made themselves.
	ActivitySourceUser ActivitySource = "user"
	// ActivitySourceSiloAI is a change the actor approved from the AI chat.
	ActivitySourceSiloAI ActivitySource = "silo_ai"
	// ActivitySourceSystem is a change no person made (e.g. a scheduled job).
	ActivitySourceSystem ActivitySource = "system"
)

// ActivityEvent is one line in a portfolio's activity feed.
type ActivityEvent struct {
	ID          uuid.UUID      `gorm:"type:uuid;primaryKey;default:uuid_generate_v4()" json:"id"`
	PortfolioID uuid.UUID      `gorm:"type:uuid;not null"                              json:"portfolio_id"`
	ActorID     *uuid.UUID     `gorm:"type:uuid"                                       json:"-"`
	Source      ActivitySource `gorm:"not null;default:'user'"                         json:"source"`
	EventType   ActivityType   `gorm:"column:event_type;not null"                      json:"type"`
	Section     string         `gorm:"not null"                                        json:"section"`
	Data        JSONB          `gorm:"type:jsonb;not null"                             json:"data"`
	CreatedAt   time.Time      `json:"created_at"`

	// Actor is filled in when the feed is read. Null for the system, and for
	// someone whose account has since been deleted.
	Actor *ActivityActor `gorm:"-" json:"actor"`
}

// TableName pins the table name.
func (ActivityEvent) TableName() string { return "portfolio_activity" }

// ActivityActor is who did it, as shown on the feed.
type ActivityActor struct {
	ID        uuid.UUID `json:"id"`
	FirstName string    `json:"first_name"`
	LastName  string    `json:"last_name"`
	AvatarURL *string   `json:"avatar_url"`
}

// ActivityQuery are the feed's query parameters.
type ActivityQuery struct {
	// Limit is how many events to return: 1 to 100, default 20.
	Limit int `form:"limit"`
	// Before is the next_cursor from the previous page; empty for the newest.
	Before string `form:"before"`
	// Section narrows the feed to one section (assets, debts, vault, members).
	Section string `form:"section"`
}

// ActivityPage is one page of the feed, newest first.
type ActivityPage struct {
	Events []ActivityEvent `json:"events"`
	// NextCursor fetches the next (older) page as ?before=…; null when there
	// is nothing older.
	NextCursor *string `json:"next_cursor"`
}

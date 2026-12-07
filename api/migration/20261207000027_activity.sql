-- +goose Up
-- Activity feed: one row per thing that happened in a portfolio, newest first.
--   actor_id  who did it; NULL for the system, and once their account is gone
--   source    'user', 'silo_ai' (a change the user approved from the AI chat)
--             or 'system'
--   section   the part of the portfolio it belongs to; members only see events
--             for sections they can open ('members' events are shown to all)
--   data      names and amounts as they were at the time, so the line still
--             reads after the thing itself is renamed or deleted

-- +goose StatementBegin
CREATE TABLE portfolio_activity (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    portfolio_id UUID        NOT NULL REFERENCES portfolios (id) ON DELETE CASCADE,
    actor_id     UUID        REFERENCES users (id) ON DELETE SET NULL,
    source       VARCHAR(20) NOT NULL DEFAULT 'user',
    event_type   VARCHAR(50) NOT NULL,
    section      VARCHAR(20) NOT NULL,
    data         JSONB       NOT NULL DEFAULT '{}'::jsonb,
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);
CREATE INDEX portfolio_activity_feed_idx ON portfolio_activity (portfolio_id, created_at DESC, id DESC);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS portfolio_activity;
-- +goose StatementEnd

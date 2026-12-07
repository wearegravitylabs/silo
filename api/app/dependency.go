// Package app wires all service dependencies together.
package app

import (
	"context"
	"strings"

	"github.com/google/uuid"
	"github.com/rs/zerolog"

	modelEnv "github.com/wearegravitylabs/silo/api/model/env"
	"github.com/wearegravitylabs/silo/api/pkg/environment"
	siloLogger "github.com/wearegravitylabs/silo/api/pkg/logger"
	"github.com/wearegravitylabs/silo/api/store"
	"github.com/wearegravitylabs/silo/api/thirdparty/ai"
	"github.com/wearegravitylabs/silo/api/thirdparty/ai/claude"
	"github.com/wearegravitylabs/silo/api/thirdparty/exchangerate"
	"github.com/wearegravitylabs/silo/api/thirdparty/market"
	"github.com/wearegravitylabs/silo/api/thirdparty/market/coingecko"
	"github.com/wearegravitylabs/silo/api/thirdparty/market/yahoo"
	"github.com/wearegravitylabs/silo/api/thirdparty/messaging/email"
	resendProvider "github.com/wearegravitylabs/silo/api/thirdparty/messaging/resend"
	"github.com/wearegravitylabs/silo/api/thirdparty/stocks"
	ngnStocks "github.com/wearegravitylabs/silo/api/thirdparty/stocks/ngnmarket"
	"github.com/wearegravitylabs/silo/api/thirdparty/storage"
)

// Dependency holds all shared dependencies available to service implementations.
type Dependency struct {
	Logger zerolog.Logger
	Env    *environment.Env

	// Store layer
	UserStore            store.UserDatabase
	PortfolioStore       store.PortfolioDatabase
	AssetStore           store.AssetDatabase
	AssetLotStore        store.AssetLotDatabase
	AssetCashFlowStore   store.AssetCashFlowDatabase
	AssetValueHistStore  store.AssetValueHistoryDatabase
	DebtBalanceHistStore store.DebtBalanceHistoryDatabase
	AssetDocumentStore   store.DocumentDatabase
	AssetNoteStore       store.NoteDatabase
	VaultStore           store.VaultDatabase
	DebtStore            store.DebtDatabase
	AutopilotStore       store.AutopilotDatabase
	ProjectionStore      store.ProjectionDatabase
	SnapshotStore        store.SnapshotDatabase
	RefreshTokenStore    store.RefreshTokenDatabase
	FolderStore          store.FolderDatabase
	ExchangeRateStore    store.ExchangeRateDatabase
	ConfirmationStore    store.ConfirmationDatabase
	SharingStore         store.SharingDatabase
	ActivityStore        store.ActivityDatabase

	// Storage bucket names (read from env, used by services that handle file I/O)
	StoragePublicBucket  string
	StoragePrivateBucket string

	// Third-party services
	StockMarket          market.MarketDataProvider // Yahoo Finance
	CryptoMarket         market.MarketDataProvider // CoinGecko
	ExchangeRateProvider exchangerate.Provider     // exchangerate-api.com
	// Stocks serves NGX + US equities (NGN Market). Nil when NGNMARKET_API_KEY is
	// unset: stock browsing is then unavailable and stock_ticker assets fall back
	// to the legacy Yahoo path in StockMarket.
	Stocks          stocks.Provider
	AIProvider      ai.AIProvider
	ObjectStorage   storage.ObjectStorage
	EmailingService email.EmailingService

	// OnAccountDeleted runs after a user deletes their account, for cleanup
	// outside the OSS tables (silo-cloud cancels the Stripe subscription and
	// drops OAuth links here). Errors are logged; they don't undo the delete.
	OnAccountDeleted []func(ctx context.Context, userID uuid.UUID) error

	// PortfolioActive reports whether a portfolio's daily jobs (price refresh,
	// autopilot) should run. Nil means every portfolio is active, which is the
	// open-source default; silo-cloud skips portfolios whose owner's plan has
	// lapsed.
	PortfolioActive func(ctx context.Context, portfolioID uuid.UUID) bool
}

// ActiveFilter returns a per-run memo of PortfolioActive, so a job asks once
// per portfolio rather than once per asset or rule.
func (d Dependency) ActiveFilter() func(ctx context.Context, portfolioID uuid.UUID) bool {
	if d.PortfolioActive == nil {
		return func(context.Context, uuid.UUID) bool { return true }
	}
	seen := map[uuid.UUID]bool{}
	return func(ctx context.Context, portfolioID uuid.UUID) bool {
		active, ok := seen[portfolioID]
		if !ok {
			active = d.PortfolioActive(ctx, portfolioID)
			seen[portfolioID] = active
		}
		return active
	}
}

// InitDp builds and returns a fully wired Dependency using the given store and env.
func InitDp(ctx context.Context, s *store.Store, env *environment.Env) Dependency {
	log := siloLogger.New()

	// Wire email provider: use Resend when API key is present, fall back to no-op for local dev.
	var emailSvc email.EmailingService
	if resendKey := env.Get(modelEnv.ResendAPIKey); resendKey != "" {
		emailSvc = resendProvider.New(
			resendKey,
			env.GetWithDefault(modelEnv.ResendFromEmail, "noreply@silo.app"),
			env.GetWithDefault(modelEnv.ResendFromName, "Silo"),
		)
	} else {
		emailSvc = email.New() // NoOpEmailer — logs to stdout
	}

	// Wire the stock data provider only when a key is configured. Assigning to
	// the interface variable only on success keeps it a true nil otherwise.
	var stockProvider stocks.Provider
	if key := env.Get(modelEnv.NGNMarketAPIKey); key != "" {
		rpm := env.GetInt(modelEnv.NGNMarketRequestsPerMinute)
		if rpm == 0 {
			rpm = 30 // the Free plan's per-minute cap
		}
		history := strings.EqualFold(strings.TrimSpace(env.Get(modelEnv.NGNMarketHistoryEnabled)), "true")
		if p, err := ngnStocks.New(key, env.Get(modelEnv.NGNMarketBaseURL), rpm, history); err != nil {
			log.Error().Err(err).Msg("NGN Market stock provider disabled")
		} else {
			stockProvider = p
		}
	} else {
		log.Warn().Msg("NGNMARKET_API_KEY not set: stock browsing and live stock prices are disabled")
	}

	return Dependency{
		Logger: log,
		Env:    env,

		// Store layer
		UserStore:            store.NewUserStore(s),
		PortfolioStore:       store.NewPortfolioStore(s),
		AssetStore:           store.NewAssetStore(s),
		AssetLotStore:        store.NewAssetLotStore(s),
		AssetCashFlowStore:   store.NewAssetCashFlowStore(s),
		AssetValueHistStore:  store.NewAssetValueHistoryStore(s),
		DebtBalanceHistStore: store.NewDebtBalanceHistoryStore(s),
		AssetDocumentStore:   store.NewAssetDocumentStore(s),
		AssetNoteStore:       store.NewAssetNoteStore(s),
		VaultStore:           store.NewVaultStore(s),
		DebtStore:            store.NewDebtStore(s),
		AutopilotStore:       store.NewAutopilotStore(s),
		ProjectionStore:      store.NewProjectionStore(s),
		SnapshotStore:        store.NewSnapshotStore(s),
		RefreshTokenStore:    store.NewRefreshTokenStore(s),
		FolderStore:          store.NewFolderStore(s),
		ExchangeRateStore:    store.NewExchangeRateStore(s),
		ConfirmationStore:    store.NewConfirmationStore(s),
		SharingStore:         store.NewSharingStore(s),
		ActivityStore:        store.NewActivityStore(s),

		StoragePublicBucket:  env.GetWithDefault(modelEnv.StorageBucket, "silo"),
		StoragePrivateBucket: env.GetWithDefault(modelEnv.StoragePrivateBucket, env.GetWithDefault(modelEnv.StorageBucket, "silo")+"-docs"),

		// Third-party
		StockMarket:          yahoo.New(env.Get(modelEnv.YahooFinanceBaseURL)),
		CryptoMarket:         coingecko.New(env.Get(modelEnv.CoinGeckoAPIKey), env.Get(modelEnv.CoinGeckoBaseURL)),
		ExchangeRateProvider: exchangerate.New(env.Get(modelEnv.ExchangeRateAPIKey), env.Get(modelEnv.ExchangeRateBaseURL)),
		Stocks:               stockProvider,
		AIProvider:           claude.New(env.Get(modelEnv.AnthropicAPIKey), env.Get(modelEnv.ClaudeModel)),
		ObjectStorage:        mustStorage(ctx, env),
		EmailingService:      emailSvc,
	}
}

// mustStorage initialises the object storage provider from env vars.
// Panics on misconfiguration (wrong provider name) so the problem is caught
// at startup rather than silently at runtime.
func mustStorage(ctx context.Context, env *environment.Env) storage.ObjectStorage {
	s, err := storage.NewFromEnv(ctx, env)
	if err != nil {
		panic("storage: " + err.Error())
	}
	return s
}

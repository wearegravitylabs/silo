// Package activity serves a portfolio's activity feed.
package activity

import (
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	apiModel "github.com/wearegravitylabs/silo/api/api/model"
	appActivity "github.com/wearegravitylabs/silo/api/app/activity"
	siloErrors "github.com/wearegravitylabs/silo/api/errors"
	"github.com/wearegravitylabs/silo/api/model"
	"github.com/wearegravitylabs/silo/api/pkg/contexts"
	"github.com/wearegravitylabs/silo/api/pkg/middleware"
)

const serviceName = "activity"

type handler struct{ svc appActivity.Activity }

// New registers GET /portfolios/:portfolioID/activity. Any member may read it;
// what they see follows the sections they can open.
func New(r *gin.RouterGroup, svc appActivity.Activity, mid *middleware.Middleware) {
	h := &handler{svc: svc}
	r.GET("/portfolios/:portfolioID/activity", mid.RequirePortfolioMember(), h.list)
}

func (h *handler) list(c *gin.Context) {
	portfolioID, err := uuid.Parse(c.Param("portfolioID"))
	if err != nil {
		apiModel.HandleErrorResponse(c, serviceName, siloErrors.ErrInvalidRequest)
		return
	}
	var q model.ActivityQuery
	if err := c.ShouldBindQuery(&q); err != nil {
		apiModel.HandleErrorResponse(c, serviceName, siloErrors.ErrInvalidRequest)
		return
	}
	callerID, _ := c.Request.Context().Value(contexts.ContextKeyUserID).(uuid.UUID)

	page, err := h.svc.List(c.Request.Context(), portfolioID, callerID, q)
	if err != nil {
		apiModel.HandleErrorResponse(c, serviceName, err)
		return
	}
	apiModel.OK(c, "activity", page)
}

package environment

import (
	"fmt"
	"strings"

	modelEnv "github.com/wearegravitylabs/silo/api/model/env"
)

// CheckPublicURLs looks for the settings that decide where people are sent:
// APP_BASE_URL builds every link in emails (invites, sign-up confirmations,
// access requests), and CORS_ALLOWED_ORIGINS lets the frontend call the API.
//
// A value still holding the template's CHANGEME placeholder, or an address
// without http(s)://, is an error: the server would otherwise start and email
// out links that go nowhere. An empty APP_BASE_URL is only a warning, since a
// server can run without sending email.
func CheckPublicURLs(e *Env) (warnings []string, err error) {
	var problems []string

	base := strings.TrimSpace(e.Get(modelEnv.AppBaseURL))
	switch {
	case base == "":
		warnings = append(warnings, modelEnv.AppBaseURL+" is not set, so links in emails will be broken. Set it to the address of the Silo frontend, e.g. https://silo.example.com")
	case strings.Contains(strings.ToUpper(base), "CHANGEME"):
		problems = append(problems, modelEnv.AppBaseURL+" still has the template placeholder ("+base+"). Set it to the address of the Silo frontend, e.g. https://silo.example.com")
	case !strings.HasPrefix(base, "http://") && !strings.HasPrefix(base, "https://"):
		problems = append(problems, modelEnv.AppBaseURL+" must start with http:// or https:// (got "+base+")")
	}

	if strings.Contains(strings.ToUpper(e.Get(modelEnv.CORSAllowedOrigins)), "CHANGEME") {
		problems = append(problems, modelEnv.CORSAllowedOrigins+" still has the template placeholder. Set it to the address of the Silo frontend")
	}

	if len(problems) > 0 {
		return warnings, fmt.Errorf("%s", strings.Join(problems, "; "))
	}
	return warnings, nil
}

package environment

import "testing"

func TestCheckPublicURLs(t *testing.T) {
	cases := []struct {
		name, base, cors string
		wantErr, wantWarn bool
	}{
		{"set right", "https://silo.example.com", "https://silo.example.com", false, false},
		{"local dev", "http://localhost:3000", "http://localhost:3000", false, false},
		{"template placeholder", "https://CHANGEME-your-frontend-domain", "https://silo.example.com", true, false},
		{"placeholder in CORS", "https://silo.example.com", "https://CHANGEME-your-frontend-domain", true, false},
		{"no scheme", "silo.example.com", "", true, false},
		{"empty", "", "", false, true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Setenv("APP_BASE_URL", c.base)
			t.Setenv("CORS_ALLOWED_ORIGINS", c.cors)
			warnings, err := CheckPublicURLs(&Env{})
			if (err != nil) != c.wantErr {
				t.Errorf("err = %v, want error: %v", err, c.wantErr)
			}
			if (len(warnings) > 0) != c.wantWarn {
				t.Errorf("warnings = %v, want some: %v", warnings, c.wantWarn)
			}
		})
	}
}

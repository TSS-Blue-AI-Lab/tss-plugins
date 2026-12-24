package reset

import (
	"crypto/rand"
	"encoding/base64"
)

const tokenBytes = 32

func newToken() (string, error) {
	token := make([]byte, tokenBytes)
	if _, err := rand.Read(token); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(token), nil
}

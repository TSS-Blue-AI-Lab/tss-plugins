package main

import (
	"errors"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
)

type store struct{ folder string }

func openStore(folder string) (*store, error) {
	if folder == "" {
		return nil, errors.New("LOCKER_DATA is not set")
	}
	return &store{folder}, nil
}

// open leaves a file that the locker controller picks up.
func (s *store) open(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil || id < 1 || id > 400 {
		http.Error(w, "unknown locker", http.StatusNotFound)
		return
	}
	if err := os.WriteFile(filepath.Join(s.folder, strconv.Itoa(id)+".open"), nil, 0o600); err != nil {
		log.Print(err)
		http.Error(w, "try again", http.StatusInternalServerError)
		return
	}
	log.Printf("locker %d opened by service", id)
	w.WriteHeader(http.StatusNoContent)
}

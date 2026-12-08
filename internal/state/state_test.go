package state

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/MaroD1M/docklens/internal/model"
	"github.com/MaroD1M/docklens/internal/store"
)

func TestSnapshotCopyReturnsEmptySlices(t *testing.T) {
	snapshot := New(nil).SnapshotCopy()

	if snapshot.Containers == nil {
		t.Error("containers should not be nil")
	}
	if snapshot.Networks == nil {
		t.Error("networks should not be nil")
	}
	if snapshot.Endpoints == nil {
		t.Error("endpoints should not be nil")
	}
	if snapshot.IPPools == nil {
		t.Error("ip pools should not be nil")
	}
	if snapshot.Warnings == nil {
		t.Error("warnings should not be nil")
	}
	if snapshot.Recent == nil {
		t.Error("recent should not be nil")
	}

	body, err := json.Marshal(snapshot)
	if err != nil {
		t.Fatal(err)
	}
	for _, field := range []string{"containers", "networks", "endpoints", "ipPools", "warnings", "recent"} {
		if strings.Contains(string(body), `"`+field+`":null`) {
			t.Errorf("%s should be encoded as an empty array", field)
		}
	}
}

func TestUpdateMetaReplacesTags(t *testing.T) {
	metadata, err := store.Load(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	appState := New(metadata)
	appState.Update(&model.Snapshot{
		ScannedAt: time.Now(),
		Endpoints: []model.Endpoint{{ID: "ep-1", Tags: []string{"collector", "shared"}}},
	})

	replacement := []string{"shared", "custom"}
	if _, ok := appState.UpdateMeta("ep-1", MetaPatch{Tags: &replacement}); !ok {
		t.Fatal("endpoint not found")
	}
	endpoint, _ := appState.Endpoint("ep-1")
	if strings.Join(endpoint.Tags, ",") != "shared,custom" {
		t.Fatalf("expected replaced tags, got %v", endpoint.Tags)
	}

	appState.Update(&model.Snapshot{
		ScannedAt: time.Now(),
		Endpoints: []model.Endpoint{{ID: "ep-1", Tags: []string{"collector", "shared"}}},
	})
	endpoint, _ = appState.Endpoint("ep-1")
	if strings.Join(endpoint.Tags, ",") != "shared,custom" {
		t.Fatalf("expected replaced tags to survive rescan, got %v", endpoint.Tags)
	}
}

func TestUpdateMetaPreservesTagsWhenNil(t *testing.T) {
	metadata, err := store.Load(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	appState := New(metadata)
	appState.Update(&model.Snapshot{
		ScannedAt: time.Now(),
		Endpoints: []model.Endpoint{{ID: "ep-1", Tags: []string{"collector"}}},
	})

	hidden := true
	if _, ok := appState.UpdateMeta("ep-1", MetaPatch{Hidden: &hidden}); !ok {
		t.Fatal("endpoint not found")
	}
	endpoint, _ := appState.Endpoint("ep-1")
	if strings.Join(endpoint.Tags, ",") != "collector" {
		t.Fatalf("expected tags preserved, got %v", endpoint.Tags)
	}

	appState.Update(&model.Snapshot{
		ScannedAt: time.Now(),
		Endpoints: []model.Endpoint{{ID: "ep-1", Tags: []string{"collector"}}},
	})
	endpoint, _ = appState.Endpoint("ep-1")
	if strings.Join(endpoint.Tags, ",") != "collector" {
		t.Fatalf("expected tags preserved after rescan, got %v", endpoint.Tags)
	}
}

func TestUpdateMetaCanClearTags(t *testing.T) {
	metadata, err := store.Load(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	appState := New(metadata)
	appState.Update(&model.Snapshot{
		ScannedAt: time.Now(),
		Endpoints: []model.Endpoint{{ID: "ep-1", Tags: []string{"collector"}}},
	})

	empty := []string{}
	if _, ok := appState.UpdateMeta("ep-1", MetaPatch{Tags: &empty}); !ok {
		t.Fatal("endpoint not found")
	}
	endpoint, _ := appState.Endpoint("ep-1")
	if len(endpoint.Tags) != 0 {
		t.Fatalf("expected tags cleared, got %v", endpoint.Tags)
	}

	appState.Update(&model.Snapshot{
		ScannedAt: time.Now(),
		Endpoints: []model.Endpoint{{ID: "ep-1", Tags: []string{"collector"}}},
	})
	endpoint, _ = appState.Endpoint("ep-1")
	if len(endpoint.Tags) != 0 {
		t.Fatalf("expected cleared tags to survive rescan, got %v", endpoint.Tags)
	}
}

func TestMetadataSurvivesIPChange(t *testing.T) {
	metadata, err := store.Load(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	appState := New(metadata)
	base := model.Endpoint{
		Scope:         model.ScopeHost,
		Container:     "app",
		ContainerPort: 80,
		Protocol:      model.ProtocolTCP,
		Port:          8080,
		Network:       "app-net",
		NetworkID:     "net-app",
	}
	first := base
	first.ID = "ep-old"
	first.IP = "192.168.1.10"
	appState.Update(&model.Snapshot{ScannedAt: time.Now(), Endpoints: []model.Endpoint{first}})

	favorite := true
	if _, ok := appState.UpdateMeta(first.ID, MetaPatch{Favorite: &favorite}); !ok {
		t.Fatal("endpoint not found")
	}

	second := base
	second.ID = "ep-new"
	second.IP = "192.168.1.20"
	appState.Update(&model.Snapshot{ScannedAt: time.Now(), Endpoints: []model.Endpoint{second}})

	updated, ok := appState.Endpoint(second.ID)
	if !ok {
		t.Fatal("updated endpoint not found")
	}
	if !updated.Favorite {
		t.Fatal("favorite metadata was lost after IP change")
	}
	overview := appState.Overview()
	if overview.Counts.IPChanges != 1 {
		t.Fatalf("expected 1 IP change, got %d", overview.Counts.IPChanges)
	}
	for _, event := range overview.Recent {
		if event.Type == "added" && strings.Contains(event.Title, "新增端点") {
			t.Fatalf("IP change should not be reported as a new endpoint: %+v", event)
		}
	}
}

func TestEndpointKeyDistinguishesNetworks(t *testing.T) {
	metadata, err := store.Load(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	appState := New(metadata)
	makeEndpoint := func(id, ip, network, networkID string) model.Endpoint {
		return model.Endpoint{
			ID:            id,
			IP:            ip,
			Scope:         model.ScopeHost,
			Container:     "app",
			ContainerPort: 80,
			Protocol:      model.ProtocolTCP,
			Port:          8080,
			Network:       network,
			NetworkID:     networkID,
		}
	}
	appState.Update(&model.Snapshot{ScannedAt: time.Now(), Endpoints: []model.Endpoint{
		makeEndpoint("ep-a", "192.168.1.10", "app-net", "net-app"),
		makeEndpoint("ep-b", "192.168.1.11", "media-net", "net-media"),
	}})
	appState.Update(&model.Snapshot{ScannedAt: time.Now(), Endpoints: []model.Endpoint{
		makeEndpoint("ep-a", "192.168.1.10", "app-net", "net-app"),
		makeEndpoint("ep-b", "192.168.1.11", "media-net", "net-media"),
	}})

	if changes := appState.Overview().Counts.IPChanges; changes != 0 {
		t.Fatalf("expected no IP changes for multi-network endpoints, got %d", changes)
	}
}

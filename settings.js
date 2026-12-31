function selectAllRoutes() {
    document.querySelectorAll(
        "#route-form-checkboxes input[type=checkbox]"
    ).forEach(checkbox => {
        checkbox.checked = true;
        map.addLayer(routeLayers[checkbox.value]);
    });
    saveSelectedRoutes();
}

function deselectAllRoutes() {
    document.querySelectorAll(
        "#route-form-checkboxes input[type=checkbox]"
    ).forEach(checkbox => {
        checkbox.checked = false;
        map.removeLayer(routeLayers[checkbox.value]);
    });
    saveSelectedRoutes();
}

function selectAllNeighborhoods() {
    document.querySelectorAll(
        "#neighborhood-form-checkboxes input[type=checkbox]"
    ).forEach(checkbox => {
        checkbox.checked = true;
        map.addLayer(neighborhoodLayers[checkbox.value]);
    });

    saveSelectedNeighborhoods();

    refreshResidentParkingSigns();
    refreshParkingMeters();
    refreshMunicipalParkingLots();
}

function deselectAllNeighborhoods() {
    document.querySelectorAll(
        "#neighborhood-form-checkboxes input[type=checkbox]"
    ).forEach(checkbox => {
        checkbox.checked = false;
        map.removeLayer(neighborhoodLayers[checkbox.value]);
    });

    saveSelectedNeighborhoods();

    refreshResidentParkingSigns();
    refreshParkingMeters();
    refreshMunicipalParkingLots();
}
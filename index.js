
var map;
var geocoder;
var shouldShowAreaHighlight = false;
var shouldShowParkingMeters = false;
var meterGZones = [];
var parkingMeters = [];
var neighborhoodLayers = {};
var routeLayers = {};
var meterLayer = L.layerGroup();

let illegalParkingLayer = L.layerGroup();
let shouldShowIllegalParking = false;
let illegalParkingReportsLoaded = false;
let illegalParkingReports = [];
let illegalParkingDetails = {};
let showAllIllegalParking = false;

var residentParkingSignsLayer = L.layerGroup();
var residentParkingSigns = [];
var shouldShowResidentParkingSigns = false;
var neighborhoodFeatures = {};
var showAllMeters = false;
var showAllResidentSigns = false;

var municipalLotsLayer = L.layerGroup();
var municipalLots = [];
var shouldShowMunicipalLots = false;

let currentGeocodedLocation = null;

let directionsData = null;
let directionsOriginalStreets = [];
let directionsStorageKey = null;
let directionGeocodeCache = {};
let lastGeocodeRequestTime = 0;
let directionsRouteLayer = L.layerGroup();

let shouldShowLogs = false;

// false = all Boston lots
// true = lots in selected neighborhoods only
const FILTER_MUNICIPAL_LOTS_BY_NEIGHBORHOOD = true;

const initialPosition = { lat: 42.3507752636, lng: -71.0748797005 };
const taggerMapId = "67a3f6d5605a8cd";

function initMap() {
    document.getElementById("map").innerHTML = "";

    map = L.map("map", {
        zoomControl: false
    }).setView(
        [initialPosition.lat, initialPosition.lng],
        15
    );

    L.control.zoom({
        position: "bottomright"
    }).addTo(map);

    map.on("click", function(e) {
        geocodeLatLng(e.latlng.lat, e.latlng.lng);
    });

    L.maplibreGL({
        style: "https://api.maptiler.com/maps/01a26ccd-217f-77ba-94dd-99c911db7159/style.json?key=wsl6admtVG6D28dsZyfp"
    }).addTo(map);

    directionsRouteLayer.addTo(map);

    const mapLibreLayer = Object.values(map._layers).find(
        layer => layer instanceof L.MaplibreGL
    );

    const glMap = mapLibreLayer.getMaplibreMap();

    glMap.on("styleimagemissing", function(e) {
        if (!glMap.hasImage(e.id)) {
            glMap.addImage(e.id, {
                width: 1,
                height: 1,
                data: new Uint8Array([0, 0, 0, 0])
            });
        }
    });

    loadNeighborhoodBoundaries();

    getSavedCustomPins().forEach(pin => {
        addLocationMarker(
            Number(pin.lat),
            Number(pin.lng),
            pin.displayName,
            false,
            pin
        );
    });

    let colorIndex = 0;
    const locationsFromQuery = getLocationsFromQuery();

    getSettingsFromQuery();

    const ROUTE_PINS_STORAGE_KEY = "taggerMapShowRoutePins";

    const showRoutePinsCheckbox = document.getElementById(
        "settings-showRoutePins"
    );

    // Default to hiding route pins unless the user previously turned them on.
    showRoutePinsCheckbox.checked =
        localStorage.getItem(ROUTE_PINS_STORAGE_KEY) === "true";

    showRoutePinsCheckbox.addEventListener("change", function() {
        localStorage.setItem(
            ROUTE_PINS_STORAGE_KEY,
            this.checked
        );

        map.getContainer().classList.toggle(
            "hide-route-pins",
            !this.checked
        );
    });

    // Apply the saved preference when the map loads.
    map.getContainer().classList.toggle(
        "hide-route-pins",
        !showRoutePinsCheckbox.checked
    );

    const parkingMetersCheckbox = document.getElementById(
        "settings-showParkingMeters"
    );

    parkingMetersCheckbox.addEventListener("change", function() {
        shouldShowParkingMeters = this.checked;

        if (this.checked) {
            refreshParkingMeters();
            meterLayer.addTo(map);
        } else {
            map.removeLayer(meterLayer);

            showAllMetersCheckbox.checked = false;
            showAllMeters = false;

            localStorage.setItem(
                "taggerMapShowAllMeters",
                "false"
            );
        }

        localStorage.setItem(
            "taggerMapShowParkingMeters",
            this.checked
        );
    });

    const residentParkingSignsCheckbox = document.getElementById(
        "settings-showResidentParkingSigns"
    );

    residentParkingSignsCheckbox.addEventListener("change", function() {
        shouldShowResidentParkingSigns = this.checked;

        if (this.checked) {
            refreshResidentParkingSigns();
            residentParkingSignsLayer.addTo(map);
        } else {
            map.removeLayer(residentParkingSignsLayer);

            showAllResidentSignsCheckbox.checked = false;
            showAllResidentSigns = false;

            localStorage.setItem(
                "taggerMapShowAllResidentSigns",
                "false"
            );
        }

        localStorage.setItem(
            "taggerMapShowResidentParkingSigns",
            this.checked
        );
    });

    // Show all meters, or only meters where payment is currently required.
    const showAllMetersCheckbox = document.getElementById(
        "settings-showAllMeters"
    );

    if (showAllMetersCheckbox) {
        const savedShowAllMeters = localStorage.getItem(
            "taggerMapShowAllMeters"
        );

        if (savedShowAllMeters !== null) {
            showAllMetersCheckbox.checked = savedShowAllMeters === "true";
        }

        showAllMeters = showAllMetersCheckbox.checked;

        function updateShowAllMetersAvailability() {
            const isEnabled = parkingMetersCheckbox.checked;

            showAllMetersCheckbox.disabled = !isEnabled;

            const label = showAllMetersCheckbox.closest("label");

            if (label) {
                label.style.opacity = isEnabled ? "1" : "0.4";
                label.style.cursor = isEnabled ? "" : "not-allowed";
            }
        }

        updateShowAllMetersAvailability();

        parkingMetersCheckbox.addEventListener(
            "change",
            updateShowAllMetersAvailability
        );

        showAllMetersCheckbox.addEventListener("change", function() {
            showAllMeters = this.checked;

            localStorage.setItem(
                "taggerMapShowAllMeters",
                this.checked
            );

            refreshParkingMeters();
        });
    }

    // Show all signs, or only signs with an active restriction.
    const showAllResidentSignsCheckbox = document.getElementById(
        "settings-showAllResidentSigns"
    );

    if (showAllResidentSignsCheckbox) {
        const savedShowAllResidentSigns = localStorage.getItem(
            "taggerMapShowAllResidentSigns"
        );

        if (savedShowAllResidentSigns !== null) {
            showAllResidentSignsCheckbox.checked =
                savedShowAllResidentSigns === "true";
        }

        showAllResidentSigns = showAllResidentSignsCheckbox.checked;

        function updateShowAllResidentAvailability() {
            const isEnabled = residentParkingSignsCheckbox.checked;

            showAllResidentSignsCheckbox.disabled = !isEnabled;

            const label = showAllResidentSignsCheckbox.closest("label");

            if (label) {
                label.style.opacity = isEnabled ? "1" : "0.4";
                label.style.cursor = isEnabled ? "" : "not-allowed";
            }
        }

        updateShowAllResidentAvailability();

        residentParkingSignsCheckbox.addEventListener(
            "change",
            updateShowAllResidentAvailability
        );

        showAllResidentSignsCheckbox.addEventListener("change", function() {
            showAllResidentSigns = this.checked;

            localStorage.setItem(
                "taggerMapShowAllResidentSigns",
                this.checked
            );

            refreshResidentParkingSigns();
        });
    }

    const municipalLotsCheckbox = document.getElementById(
        "settings-showMunicipalLots"
    );

    if (municipalLotsCheckbox) {
        municipalLotsCheckbox.addEventListener("change", function() {
            shouldShowMunicipalLots = this.checked;

            if (this.checked) {
                refreshMunicipalParkingLots();
                municipalLotsLayer.addTo(map);
            } else {
                map.removeLayer(municipalLotsLayer);
            }

            localStorage.setItem(
                "taggerMapShowMunicipalLots",
                this.checked
            );
        });
    }

    const illegalParkingCheckbox = document.getElementById(
        "settings-showIllegalParking"
    );

    if (illegalParkingCheckbox) {
        illegalParkingCheckbox.addEventListener("change", async function() {
            shouldShowIllegalParking = this.checked;

            if (this.checked) {
                if (!illegalParkingReportsLoaded) {
                    loadIllegalParkingReports();
                } else {
                    refreshIllegalParkingReports();
                }

                illegalParkingLayer.addTo(map);
            } else {
                map.removeLayer(illegalParkingLayer);

                showAllIllegalParkingCheckbox.checked = false;
                showAllIllegalParking = false;

                localStorage.setItem(
                    "taggerMapShowAllIllegalParking",
                    "false"
                );
            }

            localStorage.setItem(
                "taggerMapShowIllegalParking",
                this.checked
            );
        });
    }

    const refreshIllegalParkingButton = document.getElementById(
        "refresh-illegal-parking"
    );

    if (refreshIllegalParkingButton) {
        refreshIllegalParkingButton.addEventListener("click", async function(event) {
            event.preventDefault();
            event.stopPropagation();

            if (this.disabled) return;

            this.disabled = true;
            this.innerHTML = "&#10227;";

            try {
                await loadIllegalParkingReports();
            } finally {
                this.disabled = false;
            }
        });
    }

    const showAllIllegalParkingCheckbox = document.getElementById(
        "settings-showAllIllegalParking"
    );

    if (showAllIllegalParkingCheckbox) {
        const savedShowAllIllegalParking = localStorage.getItem(
            "taggerMapShowAllIllegalParking"
        );

        if (savedShowAllIllegalParking !== null) {
            showAllIllegalParkingCheckbox.checked =
                savedShowAllIllegalParking === "true";
        }

        showAllIllegalParking = showAllIllegalParkingCheckbox.checked;

        function updateShowAllAvailability() {
            const isEnabled = illegalParkingCheckbox.checked;

            showAllIllegalParkingCheckbox.disabled = !isEnabled;

            const showAllLabel =
                showAllIllegalParkingCheckbox.closest("label");

            if (showAllLabel) {
                showAllLabel.style.opacity = isEnabled ? "1" : "0.4";
                showAllLabel.style.cursor = isEnabled ? "" : "not-allowed";
            }
        }

        updateShowAllAvailability();

        illegalParkingCheckbox.addEventListener(
            "change",
            updateShowAllAvailability
        );

        showAllIllegalParkingCheckbox.addEventListener("change", function() {
            showAllIllegalParking = this.checked;

            localStorage.setItem(
                "taggerMapShowAllIllegalParking",
                this.checked
            );

            refreshIllegalParkingReports();
        });
    }

    for (let i in includedLocations) {
        let locations = includedLocations[i];
        const isSelected = locationsFromQuery.includes(locations.name);
        let color = colors[colorIndex];

        const routeLayer = L.layerGroup();
        routeLayers[locations.name] = routeLayer;

        addMarkers(locations, color, routeLayer);

        if (isSelected) {
            routeLayer.addTo(map);
        }

        if (isSelected) {
            for (let i in locations.meter_g_zones) {
                let gZone = locations.meter_g_zones[i];

                if (!meterGZones.includes(gZone)) {
                    meterGZones.push(gZone);
                }
            }
        }

        colorIndex++;

        if (colorIndex === colors.length) {
            colorIndex = 0;
        }
    }

    setupSideNav();
    setupSearchButton();
    setupDirectionsButton();
    setupCommentsNav();
    setupGetCurrentPosition();
    monitor_position(map);

    setTimeout(() => map.invalidateSize(), 100);
}

function setupSideNav() {
    const routeForm = document.getElementById("route-form-checkboxes");
    const locationsFromQuery = getLocationsFromQuery();

    for (let i in includedLocations) {
        let locations = includedLocations[i];

        const labelElement = document.createElement("label");

        const checkboxElement = document.createElement("input");
        checkboxElement.setAttribute("id", locations.name);
        checkboxElement.setAttribute("type", "checkbox");
        checkboxElement.setAttribute("value", locations.name);
        checkboxElement.setAttribute("name", "locations");

        checkboxElement.checked = locationsFromQuery.includes(locations.name);

        checkboxElement.addEventListener("change", function() {
            const routeLayer = routeLayers[locations.name];

            if (this.checked) {
                map.addLayer(routeLayer);
            } else {
                map.removeLayer(routeLayer);
            }

            saveSelectedRoutes();
        });

        const titleDivElement = document.createElement("div");
        titleDivElement.setAttribute("class", "navCheckBoxDiv");
        titleDivElement.textContent = locations.name;

        labelElement.appendChild(checkboxElement);
        labelElement.appendChild(titleDivElement);

        routeForm.appendChild(labelElement);
        addLineBreak(routeForm);
    }

    const navButton = document.getElementById("left-nav-control");
    const navControl = L.control({ position: "topleft" });

    navControl.onAdd = function() {
        const container = L.DomUtil.create("div", "leaflet-bar");
        container.appendChild(navButton);
        L.DomEvent.disableClickPropagation(container);
        return container;
    };

    navControl.addTo(map);
}

function setupSearchButton() {
    const navButton = document.getElementById("search-location-control");
    const navControl = L.control({ position: "topleft" });

    navControl.onAdd = function() {
        const container = L.DomUtil.create("div", "leaflet-bar");
        container.appendChild(navButton);
        L.DomEvent.disableClickPropagation(container);
        return container;
    };

    navControl.addTo(map);
}


function setupDirectionsButton() {
    const urlParams = new URLSearchParams(window.location.search);

    if (urlParams.get("admin") !== "true") {
        return;
    }

    const directionsButton = document.createElement("button");

    directionsButton.id = "directions-control";
    directionsButton.type = "button";
    directionsButton.innerHTML = "&#128506;";
    directionsButton.title = "Directions";
    directionsButton.className = "map-control";

    directionsButton.addEventListener("click", function() {
        openDirections();
    });

    const directionsControl = L.control({ position: "topleft" });

    directionsControl.onAdd = function() {
        const container = L.DomUtil.create("div", "leaflet-bar");
        container.appendChild(directionsButton);
        L.DomEvent.disableClickPropagation(container);
        return container;
    };

    directionsControl.addTo(map);
}

async function openDirections() {
    document.getElementById("directions-panel").style.display = "flex";

    if (!directionsData) {
        await loadDirections();
    }
}

function closeDirections() {
    document.getElementById("directions-panel").style.display = "none";
}

async function loadDirections() {
    const list = document.getElementById("directions-list");
    const title = document.getElementById("directions-title");

    list.textContent = "Loading directions...";

    try {
        const response = await fetch("directions/roslindale.json");

        if (!response.ok) {
            throw new Error("Could not load directions JSON.");
        }

        directionsData = await response.json();

        // Convert the new JSON route array into our working streets array.
        directionsOriginalStreets = directionsData.route.map(
            (segment, index) => ({
                ...segment,
                _originalIndex: index
            })
        );

        // Create a separate copy for the working order.
        directionsData.streets = directionsOriginalStreets.map(
            segment => ({ ...segment })
        );

        // Create a separate saved-order key for each neighborhood.
        directionsStorageKey =
            "taggerMapDirectionsOrder:" +
            encodeURIComponent(directionsData.neighborhood);

        // Restore a previously saved order, if one exists.
        try {
            const savedOrder = JSON.parse(
                localStorage.getItem(directionsStorageKey)
            );

            if (Array.isArray(savedOrder)) {
                const originalByIndex = new Map(
                    directionsOriginalStreets.map(
                        segment => [segment._originalIndex, segment]
                    )
                );

                const restored = savedOrder
                    .map(index => originalByIndex.get(index))
                    .filter(Boolean);

                const restoredIndexes = new Set(
                    restored.map(segment => segment._originalIndex)
                );

                // Include any new segments added to the JSON later.
                directionsOriginalStreets.forEach(segment => {
                    if (!restoredIndexes.has(segment._originalIndex)) {
                        restored.push(segment);
                    }
                });

                directionsData.streets = restored;
            }
        } catch (error) {
            console.warn("Could not restore saved directions order:", error);
        }

        title.textContent = directionsData.neighborhood + " Directions";

        displayDirections();

    } catch (error) {
        console.error("Directions loading error:", error);
        list.textContent = "Unable to load directions. Check the JSON file location.";
    }
}

async function geocodeDirectionPoint(street, intersection) {
    const query =
        street + " and " + intersection +
        ", " + directionsData.neighborhood +
        ", Boston, MA, USA";

    // Reuse previously found coordinates.
    if (directionGeocodeCache[query]) {
        return directionGeocodeCache[query];
    }

    // Respect Nominatim's request rate limit.
    const waitTime = Math.max(
        0,
        1100 - (Date.now() - lastGeocodeRequestTime)
    );

    if (waitTime > 0) {
        await new Promise(resolve => setTimeout(resolve, waitTime));
    }

    const url = new URL("https://nominatim.openstreetmap.org/search");

    url.searchParams.set("q", query);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "1");
    url.searchParams.set("countrycodes", "us");

    lastGeocodeRequestTime = Date.now();

    const response = await fetch(url.toString());

    if (!response.ok) {
        throw new Error("Geocoding failed: " + query);
    }

    const results = await response.json();

    if (!results.length) {
        throw new Error("Could not locate: " + query);
    }

    const coordinates = {
        lat: Number(results[0].lat),
        lon: Number(results[0].lon)
    };

    directionGeocodeCache[query] = coordinates;

    return coordinates;
}

async function geocodeDirectionStreet(street) {
    const query =
        street + ", " +
        directionsData.neighborhood +
        ", Boston, MA, USA";

    if (directionGeocodeCache[query]) {
        return directionGeocodeCache[query];
    }

    const waitTime = Math.max(
        0,
        1100 - (Date.now() - lastGeocodeRequestTime)
    );

    if (waitTime > 0) {
        await new Promise(resolve => setTimeout(resolve, waitTime));
    }

    const url = new URL(
        "https://nominatim.openstreetmap.org/search"
    );

    url.searchParams.set("q", query);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "1");
    url.searchParams.set("countrycodes", "us");

    lastGeocodeRequestTime = Date.now();

    const response = await fetch(url.toString());

    if (!response.ok) {
        throw new Error("Street lookup failed: " + street);
    }

    const results = await response.json();

    if (!results.length) {
        throw new Error("Could not locate street: " + street);
    }

    const coordinates = {
        lat: Number(results[0].lat),
        lon: Number(results[0].lon)
    };

    directionGeocodeCache[query] = coordinates;

    return coordinates;
}

async function getDirectionRoadData(street, nearbyPoint) {
    const query = `
        [out:json][timeout:25];
        way["highway"]["name"="${street}"]
        (around:1500,${nearbyPoint.lat},${nearbyPoint.lon});
        out body;
        >;
        out body;
    `;

    const response = await fetch(
        "https://overpass-api.de/api/interpreter",
        {
            method: "POST",
            body: "data=" + encodeURIComponent(query)
        }
    );

    if (!response.ok) {
        throw new Error("OpenStreetMap lookup failed: " + street);
    }

    const data = await response.json();

    const ways = data.elements.filter(
        element => element.type === "way"
    );

    const nodes = new Map(
        data.elements
            .filter(element => element.type === "node")
            .map(node => [node.id, node])
    );

    if (!ways.length) {
        throw new Error("Could not find road geometry: " + street);
    }

    return { ways, nodes };
}



async function resolveDirectionIntersection(streetA, streetB) {
    // Try both search directions.
    const searches = [
        [streetA, streetB],
        [streetB, streetA]
    ];

    for (const [startingStreet, targetStreet] of searches) {
        const approximatePoint =
            await geocodeDirectionStreet(startingStreet);

        const candidates = await locateDirectionStreet(
            targetStreet,
            approximatePoint
        );

        for (const candidate of candidates) {
            const intersection = await findSharedDirectionIntersection(
                startingStreet,
                targetStreet,
                candidate
            );

            if (intersection) {
                return intersection;
            }
        }
    }

    console.warn(
        "Could not find intersection:",
        streetA,
        "and",
        streetB
    );

    return null;
}

async function resolveAndCacheDirectionIntersection(streetA, streetB) {
    streetA = normalizeDirectionStreetName(streetA);
    streetB = normalizeDirectionStreetName(streetB);

    const cacheKey = [streetA, streetB].sort().join("|");

    if (directionIntersectionCache.has(cacheKey)) {
        return directionIntersectionCache.get(cacheKey);
    }

    const result = await resolveDirectionIntersection(
        streetA,
        streetB
    );

    directionIntersectionCache.set(cacheKey, result);

    return result;
}


async function resolveDirectionSegmentEndpoints() {
    const results = [];

    for (const segment of directionsOriginalStreets) {
        const resolved = {
            street: segment.street,
            from: null,
            to: null
        };

        for (const endpoint of ["from", "to"]) {
            const value = segment[endpoint].trim();

            // Addresses and special endpoints are handled separately.
            if (/^\d/.test(value) ||
                /^(dead end|railroad)$/i.test(value)) {
                continue;
            }

            try {
                resolved[endpoint] =
                    await resolveAndCacheDirectionIntersection(
                        segment.street,
                        value
                    );
            } catch (error) {
                console.warn(
                    "Could not resolve:",
                    segment.street,
                    endpoint,
                    value,
                    error
                );
            }
        }

        results.push(resolved);
    }

    return results;
}

function findSharedDirectionIntersection(roadA, roadB) {
    const shared = [];

    for (const wayA of roadA.ways) {
        for (const wayB of roadB.ways) {
            const commonIds = wayA.nodes.filter(
                id => wayB.nodes.includes(id)
            );

            for (const id of commonIds) {
                const node =
                    roadA.nodes.get(id) ||
                    roadB.nodes.get(id);

                if (node) {
                    shared.push({
                        id: id,
                        lat: node.lat,
                        lon: node.lon
                    });
                }
            }
        }
    }

    // Remove duplicate intersection nodes.
    return Array.from(
        new Map(shared.map(node => [node.id, node])).values()
    );
}

async function calculateDirectionRoute(start, end, mode = null) {
    mode = mode || getDirectionsMode();

    let costing = "auto";
    let costingOptions = {};

    if (mode === "walking") {
        costing = "pedestrian";
    } else if (mode === "highways") {
        costingOptions = {
            auto: {
                use_highways: 1.0
            }
        };
    } else {
        costingOptions = {
            auto: {
                use_highways: 0.0
            }
        };
    }

    const request = {
        locations: [
            { lat: Number(start.lat), lon: Number(start.lng) },
            { lat: Number(end.lat), lon: Number(end.lng) }
        ],
        costing: costing,
        costing_options: costingOptions,
        units: "kilometers"
    };

    const response = await fetch(
        "https://valhalla1.openstreetmap.de/route",
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(request)
        }
    );

    if (!response.ok) {
        const errorText = await response.text();

        console.error("Valhalla error:", response.status, errorText);
        console.error("Request sent:", request);

        throw new Error("Valhalla routing request failed: " + errorText);
    }

    const data = await response.json();

    if (data.error || !data.trip || !data.trip.legs.length) {
        throw new Error(
            data.error || "No route could be calculated."
        );
    }

    return {
        distance: data.trip.legs[0].summary.length,
        duration: data.trip.legs[0].summary.time,
        maneuvers: data.trip.legs[0].maneuvers,
        shape: data.trip.legs[0].shape
    };
}

function getDirectionBearing(start, end) {
    const toRadians = degrees => degrees * Math.PI / 180;
    const toDegrees = radians => radians * 180 / Math.PI;

    const lat1 = toRadians(start[0]);
    const lat2 = toRadians(end[0]);
    const lngDiff = toRadians(end[1] - start[1]);

    const y = Math.sin(lngDiff) * Math.cos(lat2);

    const x =
        Math.cos(lat1) * Math.sin(lat2) -
        Math.sin(lat1) * Math.cos(lat2) * Math.cos(lngDiff);

    return (toDegrees(Math.atan2(y, x)) + 360) % 360;
}

function drawDirectionRoute(
    shape,
    color = "#1976D2",
    weight = 5,
    routeNumber = null
) {
    const coordinates = decodeDirectionPolyline6(shape);

    const latLngs = coordinates.map(point => [
        point.lat,
        point.lon
    ]);

    const line = L.polyline(latLngs, {
        color: color,
        weight: weight,
        opacity: 0.85
    });

    directionsRouteLayer.addLayer(line);

    // Add directional arrows along the route.
    [0.25, 0.75].forEach(position => {
        const index = Math.min(
            Math.floor(latLngs.length * position),
            latLngs.length - 2
        );

        if (index < 0) return;

        const point = latLngs[index];
        const nextPoint = latLngs[index + 1];

        const bearing = getDirectionBearing(point, nextPoint);

        const arrow = L.marker(point, {
            icon: L.divIcon({
                className: "direction-arrow-icon",
                html:
                    '<div class="direction-arrow" style="transform: rotate(' +
                    (bearing + 90) +
                    'deg)">&#10148;</div>',
                iconSize: [22, 22],
                iconAnchor: [11, 11]
            }),
            interactive: false
        });

        directionsRouteLayer.addLayer(arrow);
    });

    // Add a numbered marker in the middle of the route.
    if (routeNumber !== null) {
        const middlePoint = latLngs[
            Math.floor(latLngs.length / 2)
        ];

        const numberMarker = L.marker(middlePoint, {
            icon: L.divIcon({
                className: "direction-number-marker",
                html: "<div>" + routeNumber + "</div>",
                iconSize: [30, 30],
                iconAnchor: [15, 15]
            }),
            interactive: false
        });

        directionsRouteLayer.addLayer(numberMarker);
    }

    return line;
}

async function drawAllDirectionRoutes() {
    const button = document.getElementById("display-directions-button");

    if (button.disabled) return;

    button.disabled = true;
    button.textContent = "Calculating...";

    try {
        if (!directionsData || !directionsData.streets.length) {
            return;
        }

        directionsRouteLayer.clearLayers();

        const streets = directionsData.streets;

        for (let i = 0; i < streets.length; i++) {
            const segment = streets[i];

            try {
                // Draw the actual street segment.
                const route = await calculateDirectionRoute(
                    segment.coords[0],
                    segment.coords[1]
                );

                drawDirectionRoute(route.shape, "#1976D2", 5, i + 1);

                console.log(
                    "Routed:",
                    segment.street,
                    route.distance,
                    "km"
                );

                // Connect this segment to the next one.
                if (i < streets.length - 1) {
                    const nextSegment = streets[i + 1];

                    const connectingRoute = await drawConnectingRoute(
                        segment.coords[1],
                        nextSegment.coords[0]
                    );

                    console.log(
                        "Connected:",
                        segment.street,
                        "to",
                        nextSegment.street,
                        connectingRoute.distance,
                        "km"
                    );
                }

            } catch (error) {
                console.error(
                    "Could not route:",
                    segment.street,
                    error
                );
            }
        }

        const routeLines = directionsRouteLayer.getLayers().filter(
            layer => layer instanceof L.Polyline
        );

        if (routeLines.length) {
            const bounds = routeLines.reduce(
                (bounds, line) => bounds.extend(line.getBounds()),
                L.latLngBounds([])
            );

            map.fitBounds(bounds, {
                padding: [50, 50]
            });
        }

    } finally {
        button.disabled = false;
        button.textContent = "Recalculate Routes";
    }
}

async function drawConnectingRoute(start, end) {
    const route = await calculateDirectionRoute(start, end);

    drawDirectionRoute(route.shape, "#888888", 4);

    return route;
}

function clearDirectionRoutes() {
    directionsRouteLayer.clearLayers();

    const button = document.getElementById("display-directions-button");

    button.textContent = "Display Routes";
}

async function testDirectionRoute() {
    const segment = directionsData.streets[0];

    const route = await calculateDirectionRoute(
        segment.coords[0],
        segment.coords[1]
    );

    directionsRouteLayer.clearLayers();

    drawDirectionRoute(route.shape);

    const bounds = directionsRouteLayer.getLayers()[0].getBounds();

    map.fitBounds(bounds, {
        padding: [50, 50]
    });

    console.log("Route result:", route);
}

function getDirectionsMode() {
    return document.getElementById("directions-mode").value;
}

function displayDirections() {
    const list = document.getElementById("directions-list");
    list.innerHTML = "";

    directionsData.streets.forEach((segment, index) => {
        const row = document.createElement("div");
        row.className = "direction-row";
        row.dataset.originalIndex = segment._originalIndex;

        const handle = document.createElement("div");
        handle.className = "direction-drag-handle";
        handle.innerHTML = "&#9776;";
        handle.title = "Drag to reorder";

        const number = document.createElement("div");
        number.className = "direction-number";
        number.textContent = index + 1;

        const details = document.createElement("div");
        details.className = "direction-details";

        const street = document.createElement("strong");
        street.textContent = segment.street;

        const intersections = document.createElement("div");
        intersections.className = "direction-intersections";
        intersections.textContent =
            "From " + segment.fromStreet + " to " + segment.toStreet;

        details.appendChild(street);
        details.appendChild(intersections);

        row.appendChild(handle);
        row.appendChild(number);
        row.appendChild(details);

        // Start dragging from the handle only.
        handle.addEventListener("pointerdown", function(event) {
            event.preventDefault();

            const draggedRow = row;
            const pointerId = event.pointerId;

            draggedRow.classList.add("dragging");

            function moveRow(moveEvent) {
                if (moveEvent.pointerId !== pointerId) return;

                moveEvent.preventDefault();

                const element = document.elementFromPoint(
                    moveEvent.clientX,
                    moveEvent.clientY
                );

                const targetRow = element
                    ? element.closest(".direction-row")
                    : null;

                if (!targetRow || targetRow === draggedRow) return;
                if (targetRow.parentElement !== list) return;

                const rect = targetRow.getBoundingClientRect();
                const halfway = rect.top + rect.height / 2;

                if (moveEvent.clientY < halfway) {
                    list.insertBefore(draggedRow, targetRow);
                } else {
                    list.insertBefore(draggedRow, targetRow.nextSibling);
                }
            }

            function finishDragging() {
                document.removeEventListener("pointermove", moveRow);
                document.removeEventListener("pointerup", finishDragging);
                document.removeEventListener("pointercancel", finishDragging);

                draggedRow.classList.remove("dragging");

                // Save the new order.
                // Save the new order using the original segment indexes.
                const originalByIndex = new Map(
                    directionsOriginalStreets.map(
                        segment => [segment._originalIndex, segment]
                    )
                );

                directionsData.streets = Array.from(list.children).map(
                    item => originalByIndex.get(Number(item.dataset.originalIndex))
                );

                // Save the order in this browser.
                localStorage.setItem(
                    directionsStorageKey,
                    JSON.stringify(
                        directionsData.streets.map(segment => segment._originalIndex)
                    )
                );

                displayDirections();
            }

            document.addEventListener("pointermove", moveRow);
            document.addEventListener("pointerup", finishDragging);
            document.addEventListener("pointercancel", finishDragging);
        });

        list.appendChild(row);
    });
}

function resetDirectionsOrder() {
    if (!directionsOriginalStreets.length) return;

    // Restore the original JSON/CSV order.
    directionsData.streets = directionsOriginalStreets.map(
        segment => ({ ...segment })
    );

    // Remove the saved order from this browser.
    localStorage.removeItem(directionsStorageKey);

    // Refresh the displayed list.
    displayDirections();
}

function openDirectionsInAppleMaps() {
    if (!directionsData || !directionsData.streets.length) {
        alert("No directions available.");
        return;
    }

    const points = [];

    // Include both endpoints of every row, in its current order.
    // Do not remove duplicates.
    directionsData.streets.forEach(segment => {
        points.push(segment.coords[0]);
        points.push(segment.coords[1]);
    });

    if (points.length < 2) {
        alert("Not enough route points.");
        return;
    }

    const params = new URLSearchParams();

    params.set(
        "source",
        `${points[0].lat},${points[0].lng}`
    );

    params.set(
        "destination",
        `${points[points.length - 1].lat},${points[points.length - 1].lng}`
    );

    // Include every intermediate point, preserving duplicates.
    for (let i = 1; i < points.length - 1; i++) {
        params.append(
            "waypoint",
            `${points[i].lat},${points[i].lng}`
        );
    }

    params.set("mode", "driving");

    window.open(
        "https://maps.apple.com/directions?" + params.toString(),
        "_blank"
    );
}

// Decode Valhalla's encoded polyline6 geometry.
function decodeDirectionPolyline6(encoded) {
    let index = 0;
    let lat = 0;
    let lon = 0;
    const coordinates = [];

    function decodeValue() {
        let result = 0;
        let shift = 0;
        let byte;

        do {
            byte = encoded.charCodeAt(index++) - 63;
            result |= (byte & 0x1f) << shift;
            shift += 5;
        } while (byte >= 0x20);

        return (result & 1)
            ? ~(result >> 1)
            : (result >> 1);
    }

    while (index < encoded.length) {
        lat += decodeValue();
        lon += decodeValue();

        coordinates.push({
            lat: lat / 1000000,
            lon: lon / 1000000
        });
    }

    return coordinates;
}


// Get road geometry from Valhalla.
async function locateDirectionStreet(street, point) {
    const response = await fetch(
        "https://valhalla1.openstreetmap.de/locate",
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                locations: [{
                    lat: point.lat,
                    lon: point.lon,
                    street: street
                }],
                costing: "auto",
                verbose: true
            })
        }
    );

    if (!response.ok) {
        throw new Error("Valhalla locate failed: " + street);
    }

    const data = await response.json();

    if (!data.length || !data[0].edges) {
        return [];
    }

    return data[0].edges.flatMap(edge => {
        const coordinates = decodeDirectionPolyline6(
            edge.edge_info.shape
        );

        return coordinates.map((point, index) => ({
            ...point,
            nodeId: edge.edge_info.osm_node_ids[index],
            street: edge.edge_info.names.join(", ")
        }));
    }).filter(point => point.nodeId != null);
}


// Calculate distance between two coordinates.
function directionPointDistance(a, b) {
    const radians = value => value * Math.PI / 180;

    const lat1 = radians(a.lat);
    const lat2 = radians(b.lat);
    const dLat = lat2 - lat1;
    const dLon = radians(b.lon - a.lon);

    const value =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1) * Math.cos(lat2) *
        Math.sin(dLon / 2) ** 2;

    return 6371000 * 2 *
        Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}


// Find an intersection between two streets.
async function findSharedDirectionIntersection(
    streetA,
    streetB,
    approximatePoint
) {
    const [pointsA, pointsB] = await Promise.all([
        locateDirectionStreet(streetA, approximatePoint),
        locateDirectionStreet(streetB, approximatePoint)
    ]);

    if (!pointsA.length || !pointsB.length) {
        return null;
    }

    // First, look for an exact shared OSM node.
    const pointsBById = new Map(
        pointsB.map(point => [String(point.nodeId), point])
    );

    for (const pointA of pointsA) {
        const pointB = pointsBById.get(String(pointA.nodeId));

        if (pointB) {
            return {
                lat: pointA.lat,
                lon: pointA.lon,
                nodeId: pointA.nodeId,
                method: "shared-node"
            };
        }
    }

    // No shared node found. Find the closest geometry points.
    let closest = null;

    for (const a of pointsA) {
        for (const b of pointsB) {
            const distance = directionPointDistance(a, b);

            if (!closest || distance < closest.distance) {
                closest = { a, b, distance };
            }
        }
    }

    if (!closest) {
        return null;
    }

    // Search at the midpoint between the closest points.
    const midpoint = {
        lat: (closest.a.lat + closest.b.lat) / 2,
        lon: (closest.a.lon + closest.b.lon) / 2
    };

    const response = await fetch(
        "https://valhalla1.openstreetmap.de/locate",
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                locations: [midpoint],
                costing: "auto",
                verbose: true
            })
        }
    );

    if (!response.ok) {
        throw new Error("Valhalla midpoint lookup failed.");
    }

    const data = await response.json();

    if (!data.length || !data[0].edges) {
        return null;
    }

    // Check whether a newly discovered edge connects
    // a node from one street to a node from the other.
    const idsA = new Set(pointsA.map(
        point => String(point.nodeId)
    ));

    const idsB = new Set(pointsB.map(
        point => String(point.nodeId)
    ));

    for (const edge of data[0].edges) {
        const names = edge.edge_info.names || [];
        const name = names.join(" ").toLowerCase();

        const isStreetA = name.includes(streetA.toLowerCase());
        const isStreetB = name.includes(streetB.toLowerCase());

        const nodeIds = edge.edge_info.osm_node_ids || [];

        if (isStreetA) {
            const matchingNode = nodeIds.find(
                id => idsB.has(String(id))
            );

            if (matchingNode != null) {
                const coordinates = decodeDirectionPolyline6(
                    edge.edge_info.shape
                );

                const index = nodeIds.findIndex(
                    id => String(id) === String(matchingNode)
                );

                if (coordinates[index]) {
                    return {
                        ...coordinates[index],
                        nodeId: matchingNode,
                        method: "midpoint-edge",
                        distance: closest.distance
                    };
                }
            }
        }

        if (isStreetB) {
            const matchingNode = nodeIds.find(
                id => idsA.has(String(id))
            );

            if (matchingNode != null) {
                const coordinates = decodeDirectionPolyline6(
                    edge.edge_info.shape
                );

                const index = nodeIds.findIndex(
                    id => String(id) === String(matchingNode)
                );

                if (coordinates[index]) {
                    return {
                        ...coordinates[index],
                        nodeId: matchingNode,
                        method: "midpoint-edge",
                        distance: closest.distance
                    };
                }
            }
        }
    }

    return null;
}

const directionIntersectionCache = new Map();

function normalizeDirectionStreetName(street) {
    return street.trim().replace(
        /\b(St|Rd|Ave|Blvd|Hwy|Dr|Ln|Ct|Pl)\.?$/i,
        suffix => ({
            st: "Street",
            rd: "Road",
            ave: "Avenue",
            blvd: "Boulevard",
            hwy: "Highway",
            dr: "Drive",
            ln: "Lane",
            ct: "Court",
            pl: "Place"
        }[suffix.replace(".", "").toLowerCase()])
    );
}

function setupCommentsNav() {
    // The comments button is positioned using the existing page CSS.
}

function addLineBreak(element) {
    const linebreak = document.createElement("br");
    element.appendChild(linebreak);
}

const ROUTES_STORAGE_KEY = "taggerMapSelectedRoutes";

function getLocationsFromQuery() {
    const savedRoutes = localStorage.getItem(ROUTES_STORAGE_KEY);

    if (savedRoutes !== null) {
        try {
            const routes = JSON.parse(savedRoutes);
            return Array.isArray(routes) ? routes : [];
        } catch (error) {
            console.error("Unable to load saved routes:", error);
        }
    }

    // Use existing URL selections once, for compatibility.
    const searchParams = new URLSearchParams(window.location.search);
    const routesFromUrl = searchParams.getAll("locations");

    if (routesFromUrl.length > 0) {
        localStorage.setItem(
            ROUTES_STORAGE_KEY,
            JSON.stringify(routesFromUrl)
        );
    }

    return routesFromUrl;
}

function saveSelectedRoutes() {
    const selectedRoutes = Array.from(
        document.querySelectorAll(
            "#route-form-checkboxes input[type=checkbox]:checked"
        )
    ).map(checkbox => checkbox.value);

    localStorage.setItem(
        ROUTES_STORAGE_KEY,
        JSON.stringify(selectedRoutes)
    );
}

const NEIGHBORHOODS_STORAGE_KEY = "taggerMapSelectedNeighborhoods";

function getNeighborhoodsFromQuery() {
    const savedNeighborhoods = localStorage.getItem(
        NEIGHBORHOODS_STORAGE_KEY
    );

    if (savedNeighborhoods !== null) {
        try {
            const neighborhoods = JSON.parse(savedNeighborhoods);
            return Array.isArray(neighborhoods) ? neighborhoods : [];
        } catch (error) {
            console.error("Unable to load saved neighborhoods:", error);
        }
    }

    // Import existing URL selections the first time.
    const searchParams = new URLSearchParams(window.location.search);
    const neighborhoodsFromUrl = searchParams.getAll("neighborhoods");

    if (neighborhoodsFromUrl.length > 0) {
        localStorage.setItem(
            NEIGHBORHOODS_STORAGE_KEY,
            JSON.stringify(neighborhoodsFromUrl)
        );
    }

    return neighborhoodsFromUrl;
}

function getSettingsFromQuery() {
    const searchParams = new URLSearchParams(window.location.search);

    const parkingMetersSettingsCheckbox = document.getElementById(
        "settings-showParkingMeters"
    );

    const shadeAreaSettingsCheckbox = document.getElementById(
        "settings-showAreaShade"
    );

    const showAreaString = searchParams.get("showAreaShade");
    
    const PARKING_METERS_STORAGE_KEY = "taggerMapShowParkingMeters";

    const savedParkingMeters = localStorage.getItem(
        PARKING_METERS_STORAGE_KEY
    );

    if (savedParkingMeters !== null) {
        shouldShowParkingMeters = savedParkingMeters === "true";
    } else {
        const showParkingMetersString = searchParams.get("showParkingMeters");

        if (showParkingMetersString !== null) {
            shouldShowParkingMeters = showParkingMetersString === "true";

            localStorage.setItem(
                PARKING_METERS_STORAGE_KEY,
                shouldShowParkingMeters
            );
        }
    }

    parkingMetersSettingsCheckbox.checked = shouldShowParkingMeters;

    if (showAreaString === "true" && shadeAreaSettingsCheckbox) {
        shouldShowAreaHighlight = true;
        shadeAreaSettingsCheckbox.checked = true;
    }

    const residentParkingSignsCheckbox = document.getElementById(
        "settings-showResidentParkingSigns"
    );

    const RESIDENT_SIGNS_STORAGE_KEY = "taggerMapShowResidentParkingSigns";

    const savedResidentSigns = localStorage.getItem(
        RESIDENT_SIGNS_STORAGE_KEY
    );

    if (savedResidentSigns !== null) {
        shouldShowResidentParkingSigns = savedResidentSigns === "true";
    } else {
        const showResidentParkingSignsString =
            searchParams.get("showResidentParkingSigns");

        if (showResidentParkingSignsString !== null) {
            shouldShowResidentParkingSigns =
                showResidentParkingSignsString === "true";

            localStorage.setItem(
                RESIDENT_SIGNS_STORAGE_KEY,
                shouldShowResidentParkingSigns
            );
        }
    }

    residentParkingSignsCheckbox.checked = shouldShowResidentParkingSigns;

    const MUNICIPAL_LOTS_STORAGE_KEY = "taggerMapShowMunicipalLots";

    const savedMunicipalLots = localStorage.getItem(
        MUNICIPAL_LOTS_STORAGE_KEY
    );

    if (savedMunicipalLots !== null) {
        shouldShowMunicipalLots = savedMunicipalLots === "true";
    } else {
        const showMunicipalLotsString = searchParams.get("showMunicipalLots");

        if (showMunicipalLotsString !== null) {
            shouldShowMunicipalLots = showMunicipalLotsString === "true";

            localStorage.setItem(
                MUNICIPAL_LOTS_STORAGE_KEY,
                shouldShowMunicipalLots
            );
        }
    }


    const municipalLotsCheckbox = document.getElementById(
        "settings-showMunicipalLots"
    );

    municipalLotsCheckbox.checked = shouldShowMunicipalLots;

    const illegalParkingCheckbox = document.getElementById(
        "settings-showIllegalParking"
    );

    const ILLEGAL_PARKING_STORAGE_KEY = "taggerMapShowIllegalParking";

    const savedIllegalParking = localStorage.getItem(
        ILLEGAL_PARKING_STORAGE_KEY
    );

    if (savedIllegalParking !== null) {
        shouldShowIllegalParking = savedIllegalParking === "true";
    } else {
        const showIllegalParkingString =
            searchParams.get("showIllegalParking");

        if (showIllegalParkingString !== null) {
            shouldShowIllegalParking =
                showIllegalParkingString === "true";

            localStorage.setItem(
                ILLEGAL_PARKING_STORAGE_KEY,
                shouldShowIllegalParking
            );
        }
    }

    illegalParkingCheckbox.checked = shouldShowIllegalParking;
}

function addMarkers(locations, color, routeLayer) {
    const areaMarkers = [];

    for (let i in locations.route) {
        let path = locations.route[i];

        for (let i in path.coords) {
            let position = path.coords[i];
            let title = "[" + locations.name + "] " + path.title;

            addMarker(position, title, color, routeLayer);
            areaMarkers.push(position);
        }

        drawLines(path.coords, color, routeLayer);
    }

    if (shouldShowAreaHighlight) {
        drawArea(areaMarkers, color, locations.name, routeLayer);
    }
}

function addMarker(location, title, color, routeLayer) {
    const pinIcon = L.divIcon({
        className: "custom-map-pin",
        html: `
            <svg width="30" height="42" viewBox="0 0 30 42"
                 xmlns="http://www.w3.org/2000/svg">
                <path
                    d="M15 1 C7 1 1 7 1 15 C1 25 15 41 15 41
                       C15 41 29 25 29 15 C29 7 23 1 15 1Z"
                    fill="${color}"
                    stroke="#333"
                    stroke-width="1.5"
                />
                <circle cx="15" cy="15" r="5" fill="white"/>
            </svg>
        `,
        iconSize: [30, 42],
        iconAnchor: [15, 42],
        popupAnchor: [0, -42]
    });

    const marker = L.marker(
        [location.lat, location.lng],
        { icon: pinIcon }
    );

    marker.bindPopup(title);
    marker.addTo(routeLayer);
}

function addMeter(location, title, color, layerGroup) {
    const marker = L.circleMarker(
        [location.lat, location.lng],
        {
            radius: 8,
            color: "black",
            weight: 2,
            opacity: 0.1,
            fillColor: color,
            fillOpacity: 0.3
        }
    );

    marker.bindPopup(document.createTextNode(title));
    marker.addTo(layerGroup);
}

function drawLines(coordinates, color, routeLayer) {
    const line = L.polyline(coordinates, {
        color: color,
        opacity: 0.7,
        weight: 5.5
    });

    line.addTo(routeLayer);
}

function drawArea(coordinates, color, title, routeLayer) {
    if (!coordinates.length) return;

    const bounds = L.latLngBounds(coordinates);

    const areaShade = L.rectangle(bounds, {
        color: color,
        weight: 0.5,
        opacity: 0.1,
        fillColor: color,
        fillOpacity: 0.1
    });

    areaShade.bindPopup(title);
    areaShade.addTo(routeLayer);
}

const neighborhoodColors = [
    "#B71C1C",
    "#0D47A1",
    "#1B5E20",
    "#6A1B9A",
    "#BF360C",
    "#00695C",
    "#7B1FA2",
    "#283593",
    "#AD1457",
    "#4E342E",
    "#33691E",
    "#E65100",
    "#00838F",
    "#37474F",
    "#880E4F"
];

function getNeighborhoodColor(name) {
    let hash = 0;

    for (let i = 0; i < name.length; i++) {
        hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }

    return neighborhoodColors[Math.abs(hash) % neighborhoodColors.length];
}

function loadNeighborhoodBoundaries() {
    fetch("boundaries/boston-neighborhoods.geojson")
        .then(response => {
            if (!response.ok) {
                throw new Error("Unable to load neighborhood boundaries");
            }
            return response.json();
        })
        .then(data => {
            const neighborhoodsFromQuery = getNeighborhoodsFromQuery();

            const neighborhoods = [...data.features].sort((a, b) =>
                a.properties.name.localeCompare(b.properties.name)
            );

            neighborhoods.forEach(feature => {
                const name = feature.properties.name;
                const color = getNeighborhoodColor(name);

                const neighborhoodLayer = L.geoJSON(feature, {
                    style: {
                        color: color,
                        weight: 5.5,
                        opacity: 0.7,
                        fillOpacity: 0
                    },

                    interactive: false,

                    onEachFeature: function(feature, layer) {
                        layer.bindTooltip(name, {
                            permanent: true,
                            direction: "center",
                            className: "neighborhood-label",
                            opacity: 1
                        });

                        layer.on("tooltipopen", function(e) {
                            e.tooltip.getElement().style.color = color;
                        });
                    }
                });

                neighborhoodLayers[name] = neighborhoodLayer;
                neighborhoodFeatures[name] = feature;

                const isSelected = neighborhoodsFromQuery.includes(name);

                if (isSelected) {
                    neighborhoodLayer.addTo(map);
                }

                const container = document.getElementById(
                    "neighborhood-form-checkboxes"
                );

                const label = document.createElement("label");
                const checkbox = document.createElement("input");

                checkbox.type = "checkbox";
                checkbox.name = "neighborhoods";
                checkbox.value = name;
                checkbox.checked = isSelected;

                checkbox.addEventListener("change", function() {
                    if (this.checked) {
                        map.addLayer(neighborhoodLayers[name]);
                    } else {
                        map.removeLayer(neighborhoodLayers[name]);
                    }

                    refreshResidentParkingSigns();
                    refreshParkingMeters();
                    refreshMunicipalParkingLots();

                    if (shouldShowIllegalParking) {
                        refreshIllegalParkingReports();
                    }

                    saveSelectedNeighborhoods();
                });

                const title = document.createElement("div");
                title.className = "navCheckBoxDiv";
                title.textContent = name;

                label.appendChild(checkbox);
                label.appendChild(title);

                container.appendChild(label);
                addLineBreak(container);
            });

            refreshParkingMeters();

            if (shouldShowParkingMeters) {
                meterLayer.addTo(map);
            }

            loadResidentParkingSigns();
            loadMunicipalParkingLots();

            // Restore Illegal Parking layer after neighborhood boundaries load
            const initialIllegalParkingCheckbox = document.getElementById(
                "settings-showIllegalParking"
            );

            if (initialIllegalParkingCheckbox && initialIllegalParkingCheckbox.checked) {
                shouldShowIllegalParking = true;

                illegalParkingLayer.addTo(map);

                if (!illegalParkingReportsLoaded) {
                    loadIllegalParkingReports();
                } else {
                    refreshIllegalParkingReports();
                }
            }
        })
        .catch(error => {
            console.error("Neighborhood boundaries error:", error);
        });
}


async function loadResidentParkingSigns() {
    try {
        const response = await fetch(
            "signs/resident_parking_signs.geojson"
        );

        if (!response.ok) {
            throw new Error("Unable to load local resident parking signs");
        }

        const data = await response.json();

        residentParkingSigns = data.features || [];

        // console.log(
        //     "Resident parking signs loaded locally:",
        //     residentParkingSigns.length
        // );

        refreshResidentParkingSigns();

        if (shouldShowResidentParkingSigns) {
            residentParkingSignsLayer.addTo(map);
        }

    } catch (error) {
        console.error("Resident parking signs error:", error);
    }
}


function pointInRing(lng, lat, ring) {
    let inside = false;

    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0];
        const yi = ring[i][1];
        const xj = ring[j][0];
        const yj = ring[j][1];

        const intersect =
            ((yi > lat) !== (yj > lat)) &&
            (lng < (xj - xi) * (lat - yi) / (yj - yi) + xi);

        if (intersect) {
            inside = !inside;
        }
    }

    return inside;
}

function pointInPolygon(lng, lat, polygon) {
    if (!polygon || polygon.length === 0) {
        return false;
    }

    if (!pointInRing(lng, lat, polygon[0])) {
        return false;
    }

    for (let i = 1; i < polygon.length; i++) {
        if (pointInRing(lng, lat, polygon[i])) {
            return false;
        }
    }

    return true;
}

function pointInNeighborhood(lng, lat, geometry) {
    if (!geometry) {
        return false;
    }

    if (geometry.type === "Polygon") {
        return pointInPolygon(lng, lat, geometry.coordinates);
    }

    if (geometry.type === "MultiPolygon") {
        return geometry.coordinates.some(polygon =>
            pointInPolygon(lng, lat, polygon)
        );
    }

    return false;
}

function getSelectedNeighborhoods() {
    return Array.from(
        document.querySelectorAll(
            "#neighborhood-form-checkboxes input[type=checkbox]:checked"
        )
    ).map(checkbox => checkbox.value);
}

function saveSelectedNeighborhoods() {
    localStorage.setItem(
        "taggerMapSelectedNeighborhoods",
        JSON.stringify(getSelectedNeighborhoods())
    );
}

function refreshResidentParkingSigns() {
    residentParkingSignsLayer.clearLayers();

    const selectedNeighborhoods = getSelectedNeighborhoods();

    if (selectedNeighborhoods.length === 0) {
        return;
    }

    residentParkingSigns.forEach(sign => {
        if (!sign.geometry) {
            return;
        }

        const coords = sign.geometry.coordinates;
        const lng = coords[0];
        const lat = coords[1];

        let neighborhoodName = null;

        for (const name of selectedNeighborhoods) {
            const feature = neighborhoodFeatures[name];

            if (
                feature &&
                pointInNeighborhood(lng, lat, feature.geometry)
            ) {
                neighborhoodName = name;
                break;
            }
        }

        if (!neighborhoodName) {
            return;
        }

        const properties = sign.properties;

        const parkingStatus = getResidentParkingStatus(
            properties.mutcdcode
        );

        const color = parkingStatus.color;

        // When Show all signs is off, keep only active restrictions.
        if (!showAllResidentSigns && color !== "#DC3545") {
            return;
        }

        const signCode = (properties.mutcdcode || "").toUpperCase();

        const isTwoHourSign = ["C", "H", "I", "J", "O"].includes(
            signCode.slice(-1)
        );

        const marker = L.circleMarker([lat, lng], {
            radius: 7,
            color: isTwoHourSign ? color : "#222",
            weight: isTwoHourSign ? 4 : 1,
            fillColor: isTwoHourSign ? "#FFFFFF" : color,
            fillOpacity: 1
        });

        const popup = document.createElement("div");

        const title = document.createElement("strong");
        title.textContent = "Resident Parking Sign";
        popup.appendChild(title);

        const details = [
            ["Sign Code", properties.mutcdcode],
            ["Restriction / Hours", getResidentParkingHours(properties.mutcdcode)],
            ["Location", properties.locationdescription],
            ["Neighborhood", neighborhoodName],
            ["Street", properties.street],
            ["Address Number", properties.addressnumber],
            ["Notes", properties.notes],
            ["Current Status", parkingStatus.status]
        ];

        details.forEach(([label, value]) => {
            if (value !== null && value !== undefined && value !== "") {
                const line = document.createElement("div");
                line.textContent = label + ": " + value;
                popup.appendChild(line);
            }
        });

        marker.bindPopup(popup);
        marker.addTo(residentParkingSignsLayer);
    });

    // console.log(
    //     "Resident parking signs currently displayed:",
    //     residentParkingSignsLayer.getLayers().length
    // );
}

function getResidentParkingHours(signCode) {
    const code = (signCode || "").toUpperCase();
    const suffix = code.match(/^PB-\d+([A-Z])?$/)?.[1] || "";

    const restrictions = {
        "": "Permit Parking Only - All day and night",
        "B": "6 PM - 8 AM",
        "C": "2-hour limit, 8 AM - 6 PM, Monday-Friday (except resident permits)",
        "D": "12:01 AM - 8 AM, Monday-Friday",
        "E": "8 AM - 6 PM, Monday-Friday",
        "F": "8 AM - 8 PM, Monday-Friday",
        "G": "6 PM - 10 AM, Monday-Friday",
        "H": "2-hour limit, 6 PM - 10 AM, Monday-Friday (except resident permits)",
        "I": "2-hour limit, 6 PM - 10 AM, Sunday-Friday (except resident permits)",
        "J": "2-hour limit, 10 AM - 2 PM, Monday-Friday (except resident permits)",
        "K": "10 AM - 2 PM, Monday-Friday",
        "M": "6 PM - 10 AM, Sunday-Friday",
        "N": "10 AM - 6 PM, Monday-Friday",
        "O": "2-hour limit, 10 AM - 6 PM, Monday-Friday (except resident permits)"
    };

    if (code.startsWith("PBS-")) {
        return "Special Resident Permit Parking - Check posted sign";
    }

    return restrictions[suffix] || "Restriction not identified - Check posted sign";
}


function refreshParkingMeters() {
    meterLayer.clearLayers();

    const selectedNeighborhoods = getSelectedNeighborhoods();

    if (selectedNeighborhoods.length === 0) {
        return;
    }

    parkingMeters.forEach(meter => {
        if (!meter.geometry || !meter.geometry.coordinates) {
            return;
        }

        const properties = meter.properties || {};

        // Only display actual physical meters that still exist.
        const assetStatus = String(
            properties.asset_status || ""
        ).trim().toLowerCase();

        if (assetStatus !== "existing") {
            return;
        }

        const [lng, lat] = meter.geometry.coordinates;

        let neighborhoodName = null;

        for (const name of selectedNeighborhoods) {
            const feature = neighborhoodFeatures[name];

            if (
                feature &&
                pointInNeighborhood(lng, lat, feature.geometry)
            ) {
                neighborhoodName = name;
                break;
            }
        }

        if (!neighborhoodName) {
            return;
        }

        const payment = getMeterPaymentStatus(
            properties.PAY_POLICY,
            properties.PARK_NO_PAY
        );

        let color = "#888888";
        let status = "Payment schedule unknown";

        if (payment.status === "paid") {
            color = "#FF8C00";
            status = "Payment required now";
        } else if (payment.status === "free") {
            color = "#28A745";
            status = "No payment required now";
        }

        // When Show All is off, only show meters requiring payment now.
        if (!showAllMeters && payment.status !== "paid") {
            return;
        }

        const marker = L.circleMarker([lat, lng], {
            radius: 8,
            color: color,
            weight: 4,
            fillColor: "#000000",
            fillOpacity: 1
        });

        const popup = document.createElement("div");

        const title = document.createElement("strong");
        title.textContent = "Parking Meter";
        popup.appendChild(title);

        const details = [
            ["Meter Number", properties.meter_number],
            ["Passport Zone", properties.G_PASSPORT_ZONES],
            ["Location", properties.address_number + " " + properties.street + ", " + neighborhoodName],
            ["Current Status", status],
            ["PM Zone", properties.G_PM_ZONE],
            ["Paid Hours / Days", properties.PAY_POLICY]
            // ["Free Hours / Days", properties.PARK_NO_PAY],
            // ["Policy Match Distance",
            //     properties.POLICY_DISTANCE_M != null
            //         ? properties.POLICY_DISTANCE_M + " meters"
            //         : null],
            // ["Match Review", properties.MATCH_REVIEW]
        ];

        details.forEach(([label, value]) => {
            if (
                value !== null &&
                value !== undefined &&
                value !== ""
            ) {
                const line = document.createElement("div");

                line.textContent = label + ": " + value;

                if (label == "Meter Number" || label == "Passport Zone") {
                    line.textContent = ""
                    const span1 = document.createElement("span");

                    span1.classList.add("meter-popup-details-label");
                    span1.textContent = label + ": ";

                    const span2 = document.createElement("span");

                    span2.classList.add("meter-popup-details-value");
                    span2.textContent = value

                    line.appendChild(span1)
                    line.appendChild(span2)
                }
                
                popup.appendChild(line);
            }
        });

        marker.bindPopup(popup);
        marker.addTo(meterLayer);
    });

    // console.log(
    //     "Physical parking meters currently displayed:",
    //     meterLayer.getLayers().length
    // );
}


function getBostonTime() {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23"
    }).formatToParts(new Date());

    const get = type => parts.find(p => p.type === type).value;

    return {
        day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
            .indexOf(get("weekday")),
        minutes: Number(get("hour")) * 60 + Number(get("minute"))
    };
}

function parseMeterTime(time, isEnd = false) {
    const match = time.match(/^(\d{1,2}):(\d{2})(AM|PM)$/);

    if (!match) return null;

    let hours = Number(match[1]);
    const minutes = Number(match[2]);
    const period = match[3];

    if (hours === 12) hours = 0;
    if (period === "PM") hours += 12;

    const totalMinutes = hours * 60 + minutes;

    if (isEnd && totalMinutes === 0) return 1440;

    return totalMinutes;
}

function parseMeterDays(dayText) {
    const days = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

    if (dayText.includes("-")) {
        const [startDay, endDay] = dayText.split("-");

        const start = days.indexOf(startDay);
        const end = days.indexOf(endDay);

        if (start === -1 || end === -1) return [];

        const result = [];
        let current = start;

        while (true) {
            result.push(current);
            if (current === end) break;
            current = (current + 1) % 7;
        }

        return result;
    }

    const day = days.indexOf(dayText);
    return day === -1 ? [] : [day];
}


function parseMeterSchedule(policy) {
    if (!policy || policy === "None") return [];

    const schedules = [];
    const entries = policy.split(",");

    for (const entry of entries) {
        const match = entry.trim().match(
            /^(\d{1,2}:\d{2}(?:AM|PM))-(\d{1,2}:\d{2}(?:AM|PM))\s+(SUN|MON|TUE|WED|THU|FRI|SAT)(?:-(SUN|MON|TUE|WED|THU|FRI|SAT))?(?:\s+\$(\d+(?:\.\d+)?)\s+(\d+))?$/i
        );

        if (!match) continue;

        const start = parseMeterTime(match[1].toUpperCase());
        const end = parseMeterTime(match[2].toUpperCase(), true);

        const dayText = match[4]
            ? `${match[3]}-${match[4]}`
            : match[3];

        const days = parseMeterDays(dayText.toUpperCase());

        if (start === null || end === null || days.length === 0) {
            continue;
        }

        schedules.push({
            start,
            end,
            days,
            rate: match[5] != null ? Number(match[5]) : null,
            limit: match[6] != null ? Number(match[6]) : null
        });
    }

    return schedules;
}

function meterScheduleIsActive(schedule, now) {
    const previousDay = (now.day + 6) % 7;

    if (schedule.start < schedule.end) {
        return (
            schedule.days.includes(now.day) &&
            now.minutes >= schedule.start &&
            now.minutes < schedule.end
        );
    }

    if (schedule.start > schedule.end) {
        return (
            (schedule.days.includes(now.day) &&
                now.minutes >= schedule.start) ||
            (schedule.days.includes(previousDay) &&
                now.minutes < schedule.end)
        );
    }

    return false;
}

function getMeterPaymentStatus(payPolicy, noPayPolicy) {
    const paidSchedules = parseMeterSchedule(payPolicy);
    const freeSchedules = parseMeterSchedule(noPayPolicy);

    if (paidSchedules.length === 0 && freeSchedules.length === 0) {
        return {
            status: "unknown",
            schedule: null
        };
    }

    const now = getBostonTime();

    const activePaidSchedule = paidSchedules.find(schedule =>
        meterScheduleIsActive(schedule, now)
    );

    if (activePaidSchedule) {
        return {
            status: "paid",
            schedule: activePaidSchedule
        };
    }

    const activeFreeSchedule = freeSchedules.find(schedule =>
        meterScheduleIsActive(schedule, now)
    );

    if (activeFreeSchedule) {
        return {
            status: "free",
            schedule: activeFreeSchedule
        };
    }

    // If neither policy explicitly covers the current time,
    // don't guess that parking is free.
    return {
        status: "unknown",
        schedule: null
    };
}


function testMeterSchedules() {
    const tests = [
        "08:00AM-08:00PM MON-SAT $0.25 120",
        "08:00AM-06:00PM MON-FRI $0.25 120, 08:00AM-08:00PM SAT $0.25 120",
        "08:00AM-08:00PM SUN-SAT $0.25 120",
        "08:00AM-12:00AM MON-FRI $1.50 120, 12:00AM-04:00PM MON-FRI $1.50 120",
        null
    ];

    tests.forEach((policy, index) => {
        console.log(
            `Test ${index + 1}:`,
            parseMeterSchedule(policy)
        );
    });
}


async function loadIllegalParkingReports() {
    const serviceCode = "3584f86f-3576-4cc3-93a4-9146b9302822";
    const perPage = 300;

    let allReports = [];
    let page = 1;

    try {
        // Only request the last 24 hours unless Show All is enabled.
        const params = new URLSearchParams({
            service_code: serviceCode,
            status: "open",
            per_page: perPage
        });

        params.set(
            "start_date",
            new Date(
                Date.now() - 7 * 24 * 60 * 60 * 1000
            ).toISOString()
        );

        while (true) {
            params.set("page", page);

            const response = await fetch(
                "https://311.boston.gov/open311/v2/requests.json?" +
                params.toString()
            );

            if (!response.ok) {
                throw new Error("Boston Open311 request failed.");
            }

            const reports = await response.json();

            if (!Array.isArray(reports)) {
                throw new Error("Unexpected Open311 response.");
            }

            allReports = allReports.concat(reports);

            logMessage(
                "Loaded Open311 batch:",
                reports.length,
                "Total:",
                allReports.length
            );

            if (reports.length < perPage) {
                break;
            }

            page++;
        }

        // Convert Open311 fields to the existing Tagger format.
        illegalParkingReports = allReports
            .filter(report => report.status !== "closed")
            .map(report => ({
                case_id: report.service_request_id,
                case_status: report.status,
                open_date: report.requested_datetime,
                full_address: report.address,
                latitude: report.lat,
                longitude: report.long,
                submitted_photo: report.media_url,
                closed_photo: null,
                on_time: null
            }));

        illegalParkingReportsLoaded = true;

        logMessage(
            "Total illegal parking reports loaded from Open311:",
            illegalParkingReports.length
        );

        refreshIllegalParkingReports();

    } catch (error) {
        console.error(
            "Unable to load illegal parking reports:",
            error
        );
    }
}

async function loadIllegalParkingDetails(report) {
    if (illegalParkingDetails[report.case_id]) {
        return illegalParkingDetails[report.case_id];
    }

    try {
        const response = await fetch(
            "https://311.boston.gov/open311/v2/requests/" +
            encodeURIComponent(report.case_id) +
            ".json"
        );

        if (!response.ok) {
            throw new Error("Unable to load report details.");
        }

        const data = await response.json();

        const details = data[0] || null;

        illegalParkingDetails[report.case_id] = details;

        return details;

    } catch (error) {
        console.error(
            "Unable to load details for:",
            report.case_id,
            error
        );

        return null;
    }
}

function formatReportedDate(dateValue) {
    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) {
        return {
            formatted: dateValue || "Unknown",
            elapsed: ""
        };
    }

    const formatted = date.toLocaleString("en-US", {
        month: "numeric",
        day: "numeric",
        year: "2-digit",
        hour: "numeric",
        minute: "2-digit"
    });

    const elapsedMs = Date.now() - date.getTime();
    const minutes = Math.floor(elapsedMs / 60000);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    let elapsed;

    if (minutes < 1) {
        elapsed = "Just now";
    } else if (minutes < 60) {
        elapsed = `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
    } else if (hours < 24) {
        elapsed = `${hours} hour${hours === 1 ? "" : "s"} ago`;
    } else {
        elapsed = `${days} day${days === 1 ? "" : "s"} ago`;
    }

    return { formatted, elapsed };
}

function refreshIllegalParkingReports() {
    illegalParkingLayer.clearLayers();

    const selectedNeighborhoods = getSelectedNeighborhoods();

    if (selectedNeighborhoods.length === 0) {
        return;
    }

    illegalParkingReports.forEach(report => {

        // By default, only show reports from the last 24 hours
        if (!showAllIllegalParking) {
            const reportedAt = new Date(report.open_date).getTime();
            const ageMs = Date.now() - reportedAt;
            const twentyFourHours = 24 * 60 * 60 * 1000;

            if (
                !Number.isFinite(reportedAt) ||
                ageMs < 0 ||
                ageMs > twentyFourHours
            ) {
                return;
            }
        }

        const lat = Number(report.latitude);
        const lng = Number(report.longitude);

        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
            return;
        }

        let neighborhoodName = null;

        for (const name of selectedNeighborhoods) {
            const feature = neighborhoodFeatures[name];

            if (
                feature &&
                pointInNeighborhood(lng, lat, feature.geometry)
            ) {
                neighborhoodName = name;
                break;
            }
        }

        if (!neighborhoodName) {
            return;
        }

        const photoUrl = report.submitted_photo || report.closed_photo;

        const marker = L.marker([lat, lng], {
            icon: L.divIcon({
                className: "illegal-parking-marker",
                html: photoUrl
                    ? `<img src="${photoUrl}" alt="">`
                    : `<span>&#9742;</span>`,
                iconSize: [28, 28],
                iconAnchor: [14, 14]
            })
        });

        const popup = document.createElement("div");

        const title = document.createElement("strong");
        title.textContent = "Illegal Parking Report";
        popup.appendChild(title);

        const reportedDate = formatReportedDate(report.open_date);

        const details = [
            ["Address", report.full_address],
            ["Neighborhood", neighborhoodName],
            ["Date Reported", reportedDate.formatted],
            ["Time Passed", reportedDate.elapsed],
            ["Report Number", report.case_id],
            ["Status", report.case_status],
            ["On Time", report.on_time]
        ];

        details.forEach(([label, value]) => {
            if (
                value !== null &&
                value !== undefined &&
                value !== ""
            ) {
                const line = document.createElement("div");
                line.textContent = label + ": " + value;
                popup.appendChild(line);
            }
        });

        marker.bindPopup(popup);
        marker.addTo(illegalParkingLayer);

        // Load original complaint and photos
        // Use complaint and photo already supplied by Open311
        if (report.description) {
            const complaint = document.createElement("div");
            complaint.style.marginTop = "8px";
            complaint.style.paddingTop = "8px";
            complaint.style.borderTop = "1px solid #ccc";

            const heading = document.createElement("strong");
            heading.textContent = "Original Complaint";

            const description = document.createElement("div");
            description.textContent = report.description;
            description.style.marginTop = "4px";
            description.style.whiteSpace = "pre-wrap";

            complaint.appendChild(heading);
            complaint.appendChild(description);

            popup.appendChild(complaint);
        }

        // Display submitted photo in popup
        if (photoUrl) {
            const imageContainer = document.createElement("div");
            imageContainer.style.marginTop = "10px";
            imageContainer.style.textAlign = "center";

            const image = document.createElement("img");
            image.src = photoUrl;
            image.alt = "Illegal parking report photo";
            image.style.maxWidth = "100%";
            image.style.maxHeight = "220px";
            image.style.width = "auto";
            image.style.height = "auto";
            image.style.objectFit = "contain";
            image.style.borderRadius = "4px";
            image.style.cursor = "zoom-in";
            image.title = "Click to view full-size image";

            image.addEventListener("click", function(event) {
                event.stopPropagation();
                window.open(photoUrl, "_blank", "noopener,noreferrer");
            });

            imageContainer.appendChild(image);
            popup.appendChild(imageContainer);
        }
    });

    logMessage(
        "Illegal parking reports displayed:",
        illegalParkingLayer.getLayers().length
    );
}

function getResidentParkingStatus(signCode) {
    const code = (signCode || "").toUpperCase();
    const suffix = code.match(/^PB-\d+([A-Z])?$/)?.[1] || "";

    // Base PB signs mean permit parking only all day.
    if (suffix === "") {
        return {
            color: "#DC3545",
            status: "Permit Parking Only - Active all day"
        };
    }

    const schedules = {
        B:  { start: 18 * 60, end: 8 * 60, days: [0,1,2,3,4,5,6] },
        D:  { start: 1, end: 8 * 60, days: [1,2,3,4,5] },
        E:  { start: 8 * 60, end: 18 * 60, days: [1,2,3,4,5] },
        F:  { start: 8 * 60, end: 20 * 60, days: [1,2,3,4,5] },
        G:  { start: 18 * 60, end: 10 * 60, days: [1,2,3,4,5] },
        K:  { start: 10 * 60, end: 14 * 60, days: [1,2,3,4,5] },
        M:  { start: 18 * 60, end: 10 * 60, days: [0,1,2,3,4,5] },
        N:  { start: 10 * 60, end: 18 * 60, days: [1,2,3,4,5] }
    };

    const isTwoHourSign = ["C", "H", "I", "J", "O"].includes(suffix);

    if (code.startsWith("PBS-") || !schedules[suffix]) {
        return {
            color: "#888888",
            status: "Schedule unknown"
        };
    }

    const schedule = schedules[suffix];
    const now = getBostonTime();

    let active = false;

    if (schedule.start < schedule.end) {
        active =
            schedule.days.includes(now.day) &&
            now.minutes >= schedule.start &&
            now.minutes < schedule.end;
    } else {
        const previousDay = (now.day + 6) % 7;

        active =
            (schedule.days.includes(now.day) &&
                now.minutes >= schedule.start) ||
            (schedule.days.includes(previousDay) &&
                now.minutes < schedule.end);
    }

    if (active && isTwoHourSign) {
        return {
            color: "#DC3545",
            status: "2-hour limit - Except Resident Permit"
        };
    }

    if (!active && isTwoHourSign) {
        return {
            color: "#28A745",
            status: "2-hour limit - Except Resident Permit (Not currently active)"
        };
    }

    if (active) {
        return {
            color: "#DC3545",
            status: "Restriction currently active"
        };
    }

    return {
        color: "#28A745",
        status: "No restriction at current day and time"
    };
}

function municipalPointInRing(point, ring) {
    const x = point[0];
    const y = point[1];
    let inside = false;

    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0];
        const yi = ring[i][1];
        const xj = ring[j][0];
        const yj = ring[j][1];

        const intersects =
            ((yi > y) !== (yj > y)) &&
            (x < (xj - xi) * (y - yi) / (yj - yi) + xi);

        if (intersects) inside = !inside;
    }

    return inside;
}

function municipalPointInPolygon(point, rings) {
    if (!rings.length || !municipalPointInRing(point, rings[0])) {
        return false;
    }

    // Exclude holes inside the polygon
    for (let i = 1; i < rings.length; i++) {
        if (municipalPointInRing(point, rings[i])) {
            return false;
        }
    }

    return true;
}

function municipalPointInGeometry(point, geometry) {
    if (!geometry) return false;

    if (geometry.type === "Polygon") {
        return municipalPointInPolygon(point, geometry.coordinates);
    }

    if (geometry.type === "MultiPolygon") {
        return geometry.coordinates.some(function(polygon) {
            return municipalPointInPolygon(point, polygon);
        });
    }

    return false;
}

function municipalLotIsInSelectedNeighborhood(feature) {
    if (!FILTER_MUNICIPAL_LOTS_BY_NEIGHBORHOOD) {
        return true;
    }

    const selectedNeighborhoods = getSelectedNeighborhoods();

    if (selectedNeighborhoods.length === 0) {
        return false;
    }

    // Use the center of the parking lot's geographic bounds
    const lotBounds = L.geoJSON(feature).getBounds();

    if (!lotBounds.isValid()) return false;

    const center = lotBounds.getCenter();
    const point = [center.lng, center.lat];

    return selectedNeighborhoods.some(function(name) {
        const neighborhood = neighborhoodFeatures[name];

        return neighborhood &&
            municipalPointInGeometry(point, neighborhood.geometry);
    });
}

function loadMunicipalParkingLots() {
    $.getJSON("boundaries/municipal_parking_lots.geojson", function(data) {
        municipalLots = data.features || [];

        refreshMunicipalParkingLots();

        if (shouldShowMunicipalLots) {
            municipalLotsLayer.addTo(map);
        }

        // console.log("Municipal parking lots loaded:", municipalLots.length);

    }).fail(function(error) {
        console.error("Unable to load municipal parking lots:", error);
    });
}

function refreshMunicipalParkingLots() {
    municipalLotsLayer.clearLayers();

    municipalLots.forEach(function(feature) {
        if (!municipalLotIsInSelectedNeighborhood(feature)) {
            return;
        }

        const properties = feature.properties || {};

        const lotNumber = properties.lotnumber;
        const street = properties.street;
        const addressNumber = properties.addressnumber;
        const neighborhood = properties.neighborhood;
        const numberOfSpaces = properties.numberofspaces;
        const evChargingStations = properties.numberofevchargingstations;
        const locationDescription = properties.locationdescription;

        const lotLayer = L.geoJSON(feature, {
            style: {
                color: "#1565C0",
                weight: 3,
                opacity: 1,
                fillColor: "#42A5F5",
                fillOpacity: 0.18
            }
        });

        const popup = document.createElement("div");

        function addPopupLine(label, value) {
            if (value === null || value === undefined || value === "") {
                return;
            }

            const line = document.createElement("div");
            const bold = document.createElement("strong");
            bold.textContent = label + ": ";
            line.appendChild(bold);
            line.appendChild(document.createTextNode(String(value)));
            popup.appendChild(line);
        }

        const heading = document.createElement("strong");
        heading.textContent = "City Parking Lot";
        popup.appendChild(heading);

        addPopupLine("Lot Number", lotNumber);
        addPopupLine("Description", locationDescription);
        addPopupLine("Address", [addressNumber, street].filter(Boolean).join(" "));
        addPopupLine("Neighborhood", neighborhood);
        addPopupLine("Spaces", numberOfSpaces);
        addPopupLine("EV Charging Stations", evChargingStations);

        lotLayer.bindPopup(popup);
        lotLayer.addTo(municipalLotsLayer);

        // Show lot number on the map when available
        if (lotNumber !== null && lotNumber !== undefined && lotNumber !== "") {
            const center = lotLayer.getBounds().getCenter();

            L.marker(center, {
                interactive: false,
                icon: L.divIcon({
                    className: "municipal-lot-label",
                    html: String(lotNumber),
                    iconSize: null
                })
            }).addTo(municipalLotsLayer);
        }
    });
}

function setupGetCurrentPosition() {
    const locationButton = document.createElement("img");
    locationButton.setAttribute("class", "current-location-button");

    const locationControl = L.control({ position: "topright" });

    locationControl.onAdd = function() {
        return locationButton;
    };

    locationControl.addTo(map);

    locationButton.addEventListener("click", () => {
        event.stopPropagation();
        if (current_lat && current_lng) {
            const pos = [current_lat, current_lng];
            map.panTo(pos);
            geocodeLatLng(current_lat, current_lng);
        }
    });
}

var bluedot_maker = null;
var current_lat, current_lng;

const monitor_position = (map) => {
    const geolocation_options = {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0
    };

    navigator.geolocation.watchPosition(
        (position) => {
            const coordinates = position.coords;

            current_lat = coordinates.latitude;
            current_lng = coordinates.longitude;

            const positionLatLng = [current_lat, current_lng];

            if (bluedot_maker == null) {
                const blueDotIcon = L.icon({
                    iconUrl: "https://upload.wikimedia.org/wikipedia/commons/8/8b/GAudit_BlueDot.png",
                    iconSize: [21, 21],
                    iconAnchor: [10, 10]
                });

                bluedot_maker = L.marker(positionLatLng, {
                    icon: blueDotIcon,
                    interactive: false,
                    zIndexOffset: 1000
                }).addTo(map);

            } else {
                bluedot_maker.setLatLng(positionLatLng);
            }
        },
        (err) => {
            console.error(err);
        },
        geolocation_options
    );
};

async function geocodeLatLng(lat, lng) {
    if (lat == null || lng == null) {
        return;
    }

    const url = new URL(
        "https://nominatim.openstreetmap.org/reverse"
    );

    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("lat", lat);
    url.searchParams.set("lon", lng);

    try {
        const response = await fetch(url);

        if (!response.ok) {
            throw new Error("Geocoding request failed");
        }

        const data = await response.json();
        const consoleText = document.getElementById("consoleText");

        currentGeocodedLocation = {
            lat: Number(lat),
            lng: Number(lng),
            displayName: data.display_name || "Address not found"
        };

        document.getElementById("add-location-marker-button").style.display =
            data.display_name ? "inline-block" : "none";

        consoleText.textContent =
            data.display_name || "Address not found";

    } catch (error) {
        console.error("Geocoding failed:", error);
    }
}

var colors = [
    "Orange",
    "Green",
    "#FF5349",
    "#5946B2",
    "#FF007C",
    "#0081AB",
    "#C46210",
    "#2E5894",
    "#9C2542",
    "#BF4F51",
    "#A57164",
    "#58427C",
    "#4A646C",
    "#85754E",
    "#319177",
    "#0A7E8C",
    "#9C7C38",
    "#8D4E85",
    "#8FD400",
    "#D98695",
    "#757575",
    "#0081AB",
    "#50BFE6",
    "Blue"
];

var includedLocations = [];

function loadLocationsFromFile() {
    var doneCount = 0;

    $.getJSON("routes/routeFiles.json", function(routeFiles) {
        for (const i in routeFiles) {
            $.getJSON("routes/" + routeFiles[i], function(routeFile) {
                includedLocations.push(routeFile);
                doneCount++;

                if (doneCount === routeFiles.length) {
                    handleLocationFinishedLoading();
                }
            });
        }
    });
}

function handleLocationFinishedLoading() {
    includedLocations.sort((a, b) => a.name.localeCompare(b.name));
    loadParkingMetersFromFile();
}

function loadParkingMetersFromFile() {
    $.getJSON("meters/Parking_Meters_Merged.geojson", function(meterData) {
        parkingMeters = meterData.features || [];

        // console.log(
        //     "Physical parking meters loaded:",
        //     parkingMeters.length
        // );

        handleParkingMetersFinishedLoading();
    }).fail(function(error) {
        console.error("Unable to load merged parking meter GeoJSON:", error);
    });
}

function handleParkingMetersFinishedLoading() {
    initMap();
}

let locationSearchMarker = null;
const CUSTOM_PINS_STORAGE_KEY = "taggerMapCustomPins";

function getSavedCustomPins() {
    try {
        const pins = JSON.parse(
            localStorage.getItem(CUSTOM_PINS_STORAGE_KEY)
        );
        return Array.isArray(pins) ? pins : [];
    } catch (error) {
        console.error("Unable to load custom pins:", error);
        return [];
    }
}

function saveCustomPins(pins) {
    localStorage.setItem(
        CUSTOM_PINS_STORAGE_KEY,
        JSON.stringify(pins)
    );
}

function toggleLocationSearch() {
    const panel = document.getElementById("location-search-panel");
    const input = document.getElementById("location-search-input");

    panel.classList.toggle("search-open");

    if (panel.classList.contains("search-open")) {
        setTimeout(() => input.focus(), 300);
    }
}

async function searchLocation() {
    const input = document.getElementById("location-search-input");
    const message = document.getElementById("location-search-message");
    const resultsContainer = document.getElementById("location-search-results");

    const query = input.value.trim();

    if (!query) {
        message.textContent = "Please enter a street address or location.";
        return;
    }

    resultsContainer.innerHTML = "";
    message.textContent = "Searching...";

    try {
        const url = new URL("https://nominatim.openstreetmap.org/search");
        url.searchParams.set("q", query);
        url.searchParams.set("format", "jsonv2");
        url.searchParams.set("limit", "5");
        url.searchParams.set("countrycodes", "us");

        const response = await fetch(url.toString(), {
            headers: {
                "Accept": "application/json"
            }
        });

        if (!response.ok) {
            throw new Error("Search request failed.");
        }

        const results = await response.json();

        if (!results.length) {
            message.textContent = "No locations found. Try another search.";
            return;
        }

        message.textContent = "Select a location:";

        results.forEach(result => {
            const button = document.createElement("button");

            button.type = "button";
            button.className = "location-search-result";
            button.textContent = result.display_name;

            button.addEventListener("click", () => {
                selectSearchLocation(result);
            });

            resultsContainer.appendChild(button);
        });

    } catch (error) {
        console.error("Location search error:", error);
        message.textContent = "Unable to search right now. Please try again.";
    }
}

function addLocationMarker(
    lat,
    lng,
    displayName,
    moveMap = false,
    savedPin = null
) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    if (moveMap) {
        map.setView([lat, lng], 18);
    }

    const locationSearchMarker = L.marker([lat, lng]).addTo(map);

    const customPin = savedPin || {
        id: Date.now() + "-" + Math.random().toString(36).slice(2),
        lat: lat,
        lng: lng,
        displayName: displayName,
        note: ""
    };

    if (!savedPin) {
        const savedPins = getSavedCustomPins();
        savedPins.push(customPin);
        saveCustomPins(savedPins);
    }

    const result = {
        lat: String(lat),
        lon: String(lng),
        display_name: displayName
    };

    const popupContent = document.createElement("div");

    const address = document.createElement("div");
    address.textContent = result.display_name;
    address.style.marginBottom = "8px";

    // Note display
    let popupNote = customPin.note || "";

    const noteDisplay = document.createElement("div");
    noteDisplay.style.marginBottom = "10px";
    noteDisplay.style.display = "none";

    // Note label
    const noteLabel = document.createElement("div");
    noteLabel.textContent = "NOTE";
    noteLabel.style.color = "007bff";
    noteLabel.style.fontWeight = "normal";
    noteLabel.style.fontSize = "8px";
    noteLabel.style.marginBottom = "2px";
    noteLabel.style.textAlign = "center";

    // User's note box
    const noteBox = document.createElement("div");
    noteBox.style.padding = "8px 10px";
    noteBox.style.border = "1px solid #999";
    noteBox.style.borderRadius = "3px";
    noteBox.style.whiteSpace = "pre-wrap";

    const noteText = document.createElement("div");
    noteText.style.color = "blue";
    noteText.style.fontWeight = "bold";
    noteText.style.fontSize = "17px";
    noteText.style.textAlign = "left";

    noteText.textContent = popupNote;
    noteDisplay.style.display = popupNote ? "block" : "none";

    noteBox.appendChild(noteText);
    noteDisplay.appendChild(noteLabel);
    noteDisplay.appendChild(noteBox);

    // Button container
    const buttonContainer = document.createElement("div");
    buttonContainer.style.display = "flex";
    buttonContainer.style.gap = "5px";
    buttonContainer.style.justifyContent = "flex-end";

    // Add note button
    const noteButton = document.createElement("button");
    noteButton.textContent = popupNote ? "Edit note" : "Add note";
    noteButton.type = "button";
    noteButton.className = "btn btn-default btn-sm";

    noteButton.addEventListener("click", function() {
        const noteArea = document.createElement("textarea");

        noteArea.value = popupNote;
        noteArea.placeholder = "Enter your note...";
        noteArea.rows = 4;
        noteArea.style.width = "100%";
        noteArea.style.minWidth = "250px";
        noteArea.style.padding = "8px";
        noteArea.style.marginBottom = "8px";
        noteArea.style.resize = "vertical";
        noteArea.className = "form-control";

        const saveButton = document.createElement("button");
        saveButton.textContent = "Save note";
        saveButton.type = "button";
        saveButton.className = "btn btn-primary btn-sm";

        const cancelButton = document.createElement("button");
        cancelButton.textContent = "Cancel";
        cancelButton.type = "button";
        cancelButton.className = "btn btn-default btn-sm";
        cancelButton.style.marginLeft = "5px";

        const editor = document.createElement("div");
        editor.appendChild(noteArea);
        editor.appendChild(saveButton);
        editor.appendChild(cancelButton);

        buttonContainer.style.display = "none";
        noteDisplay.style.display = "none";
        popupContent.insertBefore(editor, buttonContainer);

        saveButton.addEventListener("click", function(event) {
            L.DomEvent.stopPropagation(event);
            L.DomEvent.preventDefault(event);

            popupNote = noteArea.value.trim();

            const savedPins = getSavedCustomPins();
            const pinIndex = savedPins.findIndex(
                pin => pin.id === customPin.id
            );

            if (pinIndex !== -1) {
                savedPins[pinIndex].note = popupNote;
                saveCustomPins(savedPins);
            }

            const shortNote = popupNote.split(/\s+/).slice(0, 2).join(" ");

            if (shortNote) {
                locationSearchMarker.bindTooltip(shortNote, {
                    permanent: true,
                    direction: "top",
                    offset: [0, -10],
                    className: "marker-note-label"
                }).openTooltip();
            } else {
                locationSearchMarker.unbindTooltip();
            }

            noteText.textContent = popupNote;

            noteDisplay.style.display = popupNote ? "block" : "none";
            noteButton.textContent = popupNote ? "Edit note" : "Add note";

            editor.remove();
            buttonContainer.style.display = "flex";
        });

        cancelButton.addEventListener("click", function(event) {
            L.DomEvent.stopPropagation(event);
            L.DomEvent.preventDefault(event);
            editor.remove();
            buttonContainer.style.display = "flex";
            noteDisplay.style.display = popupNote ? "block" : "none";
        });

        noteArea.focus();
    });

    // Select neighborhood button
    const neighborhoodButton = document.createElement("button");
    neighborhoodButton.textContent = "Select neighborhood";
    neighborhoodButton.type = "button";
    neighborhoodButton.className = "btn btn-default btn-sm";

    neighborhoodButton.addEventListener("click", function() {
        const neighborhoodName = Object.keys(neighborhoodFeatures).find(name =>
            pointInNeighborhood(
                lng,
                lat,
                neighborhoodFeatures[name].geometry
            )
        );

        if (!neighborhoodName) {
            neighborhoodButton.textContent = "Not found";
            return;
        }

        const checkboxes = document.querySelectorAll(
            '#neighborhood-form-checkboxes input[name="neighborhoods"]'
        );

        const checkbox = Array.from(checkboxes).find(
            cb => cb.value === neighborhoodName
        );

        if (checkbox && !checkbox.checked) {
            checkbox.checked = true;
            checkbox.dispatchEvent(new Event("change", { bubbles: true }));
        }

        neighborhoodButton.textContent = checkbox
            ? "Selected"
            : "Not found";
    });

    // Remove marker button
    const removeButton = document.createElement("button");
    removeButton.textContent = "Remove";
    removeButton.type = "button";
    removeButton.className = "btn btn-default btn-sm";

    removeButton.addEventListener("click", function() {
        map.removeLayer(locationSearchMarker);

        const savedPins = getSavedCustomPins().filter(
            pin => pin.id !== customPin.id
        );

        saveCustomPins(savedPins);
    });

    buttonContainer.appendChild(noteButton);
    buttonContainer.appendChild(neighborhoodButton);
    buttonContainer.appendChild(removeButton);

    popupContent.appendChild(address);
    popupContent.appendChild(noteDisplay);
    popupContent.appendChild(buttonContainer);

    const shortNote = popupNote.split(/\s+/).slice(0, 2).join(" ");

    if (shortNote) {
        locationSearchMarker.bindTooltip(shortNote, {
            permanent: true,
            direction: "top",
            offset: [0, -10],
            className: "marker-note-label"
        }).openTooltip();
    }

    locationSearchMarker.bindPopup(popupContent);

    if (!savedPin) {
        locationSearchMarker.openPopup();
    }
}

function selectSearchLocation(result) {
    const lat = Number(result.lat);
    const lng = Number(result.lon);

    addLocationMarker(lat, lng, result.display_name, true);

    document.getElementById("location-search-panel")
        .classList.remove("search-open");
}

function logMessage(...args) {
    if (shouldShowLogs) {
        console.log(args)
    }
}

document.getElementById("location-search-input")
    .addEventListener("keydown", function(event) {
        if (event.key === "Enter") {
            event.preventDefault();
            searchLocation();
        }
    });

document.getElementById("add-location-marker-button")
    .addEventListener("click", function() {
        if (!currentGeocodedLocation) return;

        addLocationMarker(
            currentGeocodedLocation.lat,
            currentGeocodedLocation.lng,
            currentGeocodedLocation.displayName,
            false
        );
    });

loadLocationsFromFile();

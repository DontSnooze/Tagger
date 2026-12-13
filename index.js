var map;
var geocoder;
var shouldShowAreaHighlight = false
var shouldShowParkingMeters = false
var meterGZones = []
var parkingMeters = []
var neighborhoodLayers = {};
var routeLayers = {};
var meterLayer = L.layerGroup();
var residentParkingSignsLayer = L.layerGroup();
var residentParkingSigns = [];
var shouldShowResidentParkingSigns = false;
var neighborhoodFeatures = {};

const initialPosition = { lat: 42.3507752636, lng: -71.0748797005 };
const taggerMapId = "67a3f6d5605a8cd"

function initMap() {
    document.getElementById('map').innerHTML = '';
    map = L.map('map').setView(
        [initialPosition.lat, initialPosition.lng],
        15
    );

    map.on('click', function(e) {
        const lat = e.latlng.lat;
        const lng = e.latlng.lng;

        const consoleText = document.getElementById("consoleText");

        geocodeLatLng(lat, lng);
    });

    L.maplibreGL({
        style: 'https://api.maptiler.com/maps/01a26ccd-217f-77ba-94dd-99c911db7159/style.json?key=wsl6admtVG6D28dsZyfp'
    }).addTo(map);

    const mapLibreLayer = Object.values(map._layers).find(
        layer => layer instanceof L.MaplibreGL
    );

    const glMap = mapLibreLayer.getMaplibreMap();

    glMap.on("styleimagemissing", function(e) {
        // console.warn("Missing map icon:", e.id);

        if (!glMap.hasImage(e.id)) {
            glMap.addImage(e.id, {
                width: 1,
                height: 1,
                data: new Uint8Array([0, 0, 0, 0])
            });
        }
    });

    loadNeighborhoodBoundaries();

    let colorIndex = 0;
    let meterColorIndex = 0;
    let gZoneColorsDict = [];

    let locationsFromQuery = getLocationsFromQuery();

    const hasLocationFilter =
        new URLSearchParams(window.location.search).has("locationsFilter");

    getSettingsFromQuery();

    const parkingMetersCheckbox = document.getElementById(
        "settings-showParkingMeters"
    );

    parkingMetersCheckbox.addEventListener("change", function() {
        shouldShowParkingMeters = this.checked;

        if (this.checked) {
            meterLayer.addTo(map);
        } else {
            map.removeLayer(meterLayer);
        }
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
        }
    });

    for (let i in includedLocations) {
        let locations = includedLocations[i];

        const isSelected = locationsFromQuery.includes(locations.name);

        let color = colors[colorIndex];

        // Create a separate layer group for this route
        const routeLayer = L.layerGroup();

        routeLayers[locations.name] = routeLayer;

        // Add all route elements to this group
        addMarkers(locations, color, routeLayer);

        // Only display selected routes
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

        if (colorIndex == colors.length) {
            colorIndex = 0;
        }
    }

    
    for (let i in parkingMeters) {
        let meter = parkingMeters[i];

        var gZone = meter.properties.G_ZONE;

        if (!meterGZones.includes(gZone)) {
            continue;
        }

        let objectId = meter.properties.OBJECTID;
        let meterId = meter.properties.METER_ID;
        let blkNo = meter.properties.BLK_NO;
        let meterType = meter.properties.METER_TYPE;
        let streetName = meter.properties.STREET;
        let gPmZone = meter.properties.G_PM_ZONE;
        let gDistrict = meter.properties.G_DISTRICT;
        let gPassportZones = meter.properties.G_PASSPORT_ZONES;
        let payPolicy = meter.properties.PAY_POLICY;

        var color = "";

        if (gZone == null) {
            gZone = "null";
            gZoneColorsDict[gZone] = "Gray";
        }

        if (gZoneColorsDict[gZone] == null) {
            meterColorIndex++;

            if (meterColorIndex >= colors.length) {
                meterColorIndex = 0;
            }

            gZoneColorsDict[gZone] = colors[meterColorIndex];
        }

        color = gZoneColorsDict[gZone];

        var title = "";
        title += "[objectId: " + objectId + "]\n";
        title += "[meterId: " + meterId + "]\n";
        title += "[blkNo: " + blkNo + "]\n";
        title += "[meterType: " + meterType + "]\n";
        title += "[streetName: " + streetName + "]\n";
        title += "[gZone: " + gZone + "]\n";
        title += "[gPmZone: " + gPmZone + "]\n";
        title += "[gDistrict: " + gDistrict + "]\n";
        title += "[gPassportZones: " + gPassportZones + "]\n";
        title += "[payPolicy: " + payPolicy + "]\n";

        let geo = meter.geometry;

        if (!geo) {
            console.log(i + ": geometry is null");
            continue;
        }

        var coords = geo.coordinates;

        let location = {
            lng: coords[0],
            lat: coords[1]
        };

        addMeter(location, title, color, meterLayer);
    }

    if (shouldShowParkingMeters) {
        meterLayer.addTo(map);
    }
    

    setupSideNav();
    setupCommentsNav();
    setupGetCurrentPosition();
    monitor_position(map);

    // Make sure the map renders correctly after initialization.
    setTimeout(() => map.invalidateSize(), 100);
}

function setupSideNav() {
    var routeForm = document.getElementById("route-form-checkboxes")
    const locationsFromQuery = getLocationsFromQuery()

    for (let i in includedLocations) {
        let locations = includedLocations[i]
        
        var labelElement = document.createElement("label")

        var checkboxElement = document.createElement("input")
        checkboxElement.setAttribute("id", locations.name)
        checkboxElement.setAttribute("type", "checkbox")
        checkboxElement.setAttribute("value", locations.name)
        checkboxElement.setAttribute("name", "locations")
        
        checkboxElement.checked = locationsFromQuery.includes(locations.name);

        checkboxElement.addEventListener("change", function() {
            const routeLayer = routeLayers[locations.name];

            if (this.checked) {
                map.addLayer(routeLayer);
            } else {
                map.removeLayer(routeLayer);
            }
        });

        var titleDivElement = document.createElement("div")
        titleDivElement.setAttribute("class", "navCheckBoxDiv")
        titleDivElement.innerHTML += locations.name

        labelElement.appendChild(checkboxElement)
        labelElement.appendChild(titleDivElement)

        routeForm.appendChild(labelElement)
        addLineBreak(routeForm)
    }

    const navButton = document.getElementById("left-nav-control");

    const navControl = L.control({ position: 'topleft' });

    navControl.onAdd = function() {
    const container = L.DomUtil.create('div', 'leaflet-bar');

    container.appendChild(navButton);

    L.DomEvent.disableClickPropagation(container);

    return container;
};

navControl.addTo(map);
}

function setupCommentsNav() {
    // The comments button is positioned using the existing page CSS.
}

function addLineBreak(element) {
    linebreak = document.createElement("br");
    element.appendChild(linebreak);
}

function getLocationsFromQuery() {
    const searchParams = new URLSearchParams(window.location.search)
    var locations = searchParams.getAll("locations")

    if (!locations) {
        locations = []
    }

    return locations
}

function getNeighborhoodsFromQuery() {
    const searchParams = new URLSearchParams(window.location.search);
    return searchParams.getAll("neighborhoods");
}

function getSettingsFromQuery() {
    const searchParams = new URLSearchParams(window.location.search)
    const parkingMetersSettingsCheckbox = document.getElementById("settings-showParkingMeters")
    const shadeAreaSettingsCheckbox = document.getElementById("settings-showAreaShade")

    var showAreaString = searchParams.get("showAreaShade")
    var showParkingMetersString = searchParams.get("showParkingMeters")
    
    if (showParkingMetersString == "true") {
        shouldShowParkingMeters = true
        parkingMetersSettingsCheckbox.setAttribute("checked", "true")
    }
    if (showAreaString == "true") {
        shouldShowAreaHighlight = true
        shadeAreaSettingsCheckbox.setAttribute("checked", "true")
    }

    const residentParkingSignsCheckbox = document.getElementById(
        "settings-showResidentParkingSigns"
    );

    const showResidentParkingSignsString =
        searchParams.get("showResidentParkingSigns");

    if (showResidentParkingSignsString === "true") {
        shouldShowResidentParkingSigns = true;
        residentParkingSignsCheckbox.checked = true;
    }
}

function addMarkers(locations, color, routeLayer) {
    var colorIndex = 0;
    var areaMarkers = [];

    for (let i in locations.route) {
        let path = locations.route[i];

        for (let i in path.coords) {
            let position = path.coords[i];
            let title = "[" + locations.name + "] " + path.title;

            addMarker(position, title, color, routeLayer);
            areaMarkers.push(position);
        }

        drawLines(path.coords, color, routeLayer);

        colorIndex++;

        if (colorIndex == colors.length) {
            colorIndex = 0;
        }
    }

    if (shouldShowAreaHighlight) {
        drawArea(areaMarkers, color, locations.name, routeLayer);
    }
}


function addMarker(location, title, color, routeLayer) {

    const pinIcon = L.divIcon({
        className: 'custom-map-pin',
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

    const marker = L.marker([
        location.lat,
        location.lng
    ], {
        icon: pinIcon
    });

    marker.bindPopup(title);

    marker.addTo(routeLayer);
}


function addMeter(location, title, color, layerGroup) {
    const marker = L.circleMarker([
        location.lat,
        location.lng
    ], {
        radius: 8,
        color: "black",
        weight: 2,
        opacity: 0.1,
        fillColor: color,
        fillOpacity: 0.3
    });

    marker.bindPopup(
        document.createTextNode(title)
    );

    marker.addTo(layerGroup);
}

function drawLines(coordinates, color, routeLayer) {
    const line = L.polyline(coordinates, {
        color: color,
        opacity: 0.6,
        weight: 3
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
    "#B71C1C", // Dark red
    "#0D47A1", // Dark blue
    "#1B5E20", // Dark green
    "#6A1B9A", // Dark purple
    "#BF360C", // Burnt orange
    "#00695C", // Dark teal
    "#7B1FA2", // Purple
    "#283593", // Indigo
    "#AD1457", // Dark pink
    "#4E342E", // Brown
    "#33691E", // Olive green
    "#E65100", // Deep orange
    "#00838F", // Dark cyan
    "#37474F", // Blue gray
    "#880E4F"  // Burgundy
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
            const hasNeighborhoodFilter = new URLSearchParams(window.location.search).has("neighborhoodsFilter");
            const neighborhoods = [...data.features].sort((a, b) =>
                a.properties.name.localeCompare(b.properties.name)
            );

            neighborhoods.forEach(feature => {
                const name = feature.properties.name;
                const color = getNeighborhoodColor(name);

                const neighborhoodLayer = L.geoJSON(feature, {
                    style: {
                        color: color,
                        weight: 2.5,
                        opacity: 1,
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

                // Show only selected neighborhoods
                const isSelected = neighborhoodsFromQuery.includes(name);

                if (isSelected) {
                    neighborhoodLayer.addTo(map);
                }

                // Create checkbox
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
                });

                const title = document.createElement("div");
                title.className = "navCheckBoxDiv";
                title.textContent = name;

                label.appendChild(checkbox);
                label.appendChild(title);

                container.appendChild(label);

                addLineBreak(container);
            });

            loadResidentParkingSigns();
        })
        .catch(error => {
            console.error("Neighborhood boundaries error:", error);
        });
}

async function loadResidentParkingSigns() {
    const baseUrl =
        "https://gisportal.boston.gov/arcgis/rest/services/BTD/Cartegraph_BTD_readonly/FeatureServer/26/query";

    const pageSize = 2000;
    let offset = 0;
    let allSigns = [];

    try {
        while (true) {
            const params = new URLSearchParams({
                where: "mutcdcode LIKE 'PB-%'",
                outFields: "objectid,mutcdcode,variabletext,locationdescription,notes,street,addressnumber",
                returnGeometry: "true",
                outSR: "4326",
                f: "geojson",
                resultOffset: offset,
                resultRecordCount: pageSize
            });

            const response = await fetch(
                baseUrl + "?" + params.toString()
            );

            if (!response.ok) {
                throw new Error("Resident parking signs request failed");
            }

            const data = await response.json();

            const features = data.features || [];

            allSigns.push(...features);

            console.log(
                "Loaded resident parking signs:",
                allSigns.length
            );

            if (features.length < pageSize) {
                break;
            }

            offset += pageSize;
        }

        residentParkingSigns = allSigns;

        console.log(
            "Total resident parking signs loaded:",
            residentParkingSigns.length
        );

        refreshResidentParkingSigns();

    } catch (error) {
        console.error("Resident parking signs error:", error);
    }
}

function pointInRing(lng, lat, ring) {
    let inside = false;

    for (
        let i = 0, j = ring.length - 1;
        i < ring.length;
        j = i++
    ) {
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

    // Must be inside the outer ring
    if (!pointInRing(lng, lat, polygon[0])) {
        return false;
    }

    // Must not be inside any holes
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
        return pointInPolygon(
            lng,
            lat,
            geometry.coordinates
        );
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

        const marker = L.circleMarker([lat, lng], {
            radius: 6,
            color: "#222",
            weight: 1,
            fillColor: parkingStatus.color,
            fillOpacity: 0.95
        });

        // Build popup safely using textContent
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

    console.log(
        "Resident parking signs currently displayed:",
        residentParkingSignsLayer.getLayers().length
    );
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

function getResidentParkingStatus(signCode) {
    const code = (signCode || "").toUpperCase();
    const suffix = code.match(/^PB-\d+([A-Z])?$/)?.[1] || "";

    // No time restriction: active all day
    if (suffix === "") {
        return {
            color: "#28A745",
            status: "Active all day"
        };
    }

    // Start time, end time, and days when restriction begins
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

    // Check whether this is a 2-hour restriction sign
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
        // Same-day schedule
        active =
            schedule.days.includes(now.day) &&
            now.minutes >= schedule.start &&
            now.minutes < schedule.end;
    } else {
        // Overnight schedule
        const previousDay = (now.day + 6) % 7;

        active =
            (schedule.days.includes(now.day) &&
                now.minutes >= schedule.start) ||
            (schedule.days.includes(previousDay) &&
                now.minutes < schedule.end);
    }

    if (active && isTwoHourSign) {
        return {
            color: "#FFD700",
            status: "2-hour limit - Except Resident Permit"
        };
    }

    if (!active && isTwoHourSign) {
        return {
            color: "#DC3545",
            status: "2-hour limit - Except Resident Permit (Not currently active)"
        };
    }

    if (active) {
        return {
            color: "#FF8C00",
            status: "Restriction currently active"
        };
    }

    return {
        color: "#DC3545",
        status: "No restriction at current day and time"
    };
}


function selectAllNeighborhoods() {
    document.querySelectorAll(
        "#neighborhood-form-checkboxes input[type=checkbox]"
    ).forEach(checkbox => {
        checkbox.checked = true;
        map.addLayer(neighborhoodLayers[checkbox.value]);
    });

    refreshResidentParkingSigns();
}

function deselectAllNeighborhoods() {
    document.querySelectorAll(
        "#neighborhood-form-checkboxes input[type=checkbox]"
    ).forEach(checkbox => {
        checkbox.checked = false;
        map.removeLayer(neighborhoodLayers[checkbox.value]);
    });

    refreshResidentParkingSigns();
}

function setupGetCurrentPosition() {
    const locationButton = document.createElement("img");

    locationButton.setAttribute("class", "current-location-button");

    const locationControl = L.control({ position: 'topright' });

    locationControl.onAdd = function() {
        return locationButton;
    };

    locationControl.addTo(map);

    locationButton.addEventListener("click", () => {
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
    var geolocation_options = {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
    };

    navigator.geolocation.watchPosition(
        (position) => {
            var coordinates = position.coords;

            current_lat = coordinates.latitude;
            current_lng = coordinates.longitude;

            const positionLatLng = [
                current_lat,
                current_lng
            ];

            if (bluedot_maker == null) {
                const blueDotIcon = L.icon({
                    iconUrl: 'https://upload.wikimedia.org/wikipedia/commons/8/8b/GAudit_BlueDot.png',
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
]

var includedLocations = []

function loadLocationsFromFile() {
    var doneCount = 0

    // const test = document.getElementById("test")
    // test.textContent = JSON.stringify(locationsB11, undefined, 2); 
    
    $.getJSON("routes/routeFiles.json", function(routeFiles) {
        for (const i in routeFiles) {
            $.getJSON("routes/" + routeFiles[i], function(routeFile) {
                includedLocations.push(routeFile)
                doneCount++
                if (doneCount == routeFiles.length) {
                    handleLocationFinishedLoading()
                }
            })
        }
    })
}

function handleLocationFinishedLoading() {
    includedLocations.sort((a, b) => a.name.localeCompare(b.name));
    loadParkingMetersFromFile()
}

function loadParkingMetersFromFile() {
    $.getJSON("meters/Parking_Meters.geojson", function(meterData) {
        parkingMeters = meterData.features
        handleParkingMetersFinishedLoading()
    })
}

function handleParkingMetersFinishedLoading() {
    // init map
    initMap()
}

loadLocationsFromFile()



var map;
var geocoder;
var shouldShowAreaHighlight = false;
var shouldShowParkingMeters = false;
var meterGZones = [];
var parkingMeters = [];
var neighborhoodLayers = {};
var routeLayers = {};
var meterLayer = L.layerGroup();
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

    let colorIndex = 0;
    const locationsFromQuery = getLocationsFromQuery();

    getSettingsFromQuery();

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

    // Show all meters, or only meters where payment is currently required.
    const showAllMetersCheckbox = document.getElementById(
        "settings-showAllMeters"
    );

    if (showAllMetersCheckbox) {
        showAllMeters = showAllMetersCheckbox.checked;

        showAllMetersCheckbox.addEventListener("change", function() {
            showAllMeters = this.checked;
            refreshParkingMeters();
        });
    }

    // Show all signs, or only signs with an active restriction.
    const showAllResidentSignsCheckbox = document.getElementById(
        "settings-showAllResidentSigns"
    );

    if (showAllResidentSignsCheckbox) {
        showAllResidentSigns = showAllResidentSignsCheckbox.checked;

        showAllResidentSignsCheckbox.addEventListener("change", function() {
            showAllResidentSigns = this.checked;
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

function setupCommentsNav() {
    // The comments button is positioned using the existing page CSS.
}

function addLineBreak(element) {
    const linebreak = document.createElement("br");
    element.appendChild(linebreak);
}

function getLocationsFromQuery() {
    const searchParams = new URLSearchParams(window.location.search);
    return searchParams.getAll("locations");
}

function getNeighborhoodsFromQuery() {
    const searchParams = new URLSearchParams(window.location.search);
    return searchParams.getAll("neighborhoods");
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
    const showParkingMetersString = searchParams.get("showParkingMeters");

    if (showParkingMetersString === "true") {
        shouldShowParkingMeters = true;
        parkingMetersSettingsCheckbox.checked = true;
    }

    if (showAreaString === "true" && shadeAreaSettingsCheckbox) {
        shouldShowAreaHighlight = true;
        shadeAreaSettingsCheckbox.checked = true;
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

    const municipalLotsCheckbox = document.getElementById(
        "settings-showMunicipalLots"
    );

    const showMunicipalLotsString = searchParams.get("showMunicipalLots");

    if (showMunicipalLotsString === "true") {
        shouldShowMunicipalLots = true;
        municipalLotsCheckbox.checked = true;
    }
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

function selectAllNeighborhoods() {
    document.querySelectorAll(
        "#neighborhood-form-checkboxes input[type=checkbox]"
    ).forEach(checkbox => {
        checkbox.checked = true;
        map.addLayer(neighborhoodLayers[checkbox.value]);
    });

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

    refreshResidentParkingSigns();
    refreshParkingMeters();
    refreshMunicipalParkingLots();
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

function addLocationMarker(lat, lng, displayName, moveMap = false) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    if (moveMap) {
        map.setView([lat, lng], 18);
    }

    if (locationSearchMarker) {
        map.removeLayer(locationSearchMarker);
    }

    locationSearchMarker = L.marker([lat, lng]).addTo(map);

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
    let popupNote = "";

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
    noteButton.textContent = "Add note";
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
        locationSearchMarker = null;
    });

    buttonContainer.appendChild(noteButton);
    buttonContainer.appendChild(neighborhoodButton);
    buttonContainer.appendChild(removeButton);

    popupContent.appendChild(address);
    popupContent.appendChild(noteDisplay);
    popupContent.appendChild(buttonContainer);

    locationSearchMarker
        .bindPopup(popupContent)
        .openPopup();
}

function selectSearchLocation(result) {
    const lat = Number(result.lat);
    const lng = Number(result.lon);

    addLocationMarker(lat, lng, result.display_name, true);

    document.getElementById("location-search-panel")
        .classList.remove("search-open");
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

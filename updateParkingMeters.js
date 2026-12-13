
const fs = require("fs");
const path = require("path");

async function updateParkingMeters() {

    const baseUrl =
        "https://gisportal.boston.gov/ArcGIS/rest/services/BTD/Cartegraph_BTD_readonly/FeatureServer/15/query";

    const pageSize = 2000;
    let offset = 0;
    let allMeters = [];

    const fields = [
        "OBJECTID",
        "Meter_Number",
        "Street",
        "Address_Number",
        "Neighborhood",
        "Days",
        "Times",
        "Time_Limit",
        "Pay_Rate",
        "Meter_Type",
        "Inactive",
        "Asset_Status",
        "Location_Description",
        "Retired",
        "Replaced"
    ].join(",");

    console.log("Checking Boston parking meter data...");

    try {

        while (true) {

            const params = new URLSearchParams({
                where: "1=1",
                outFields: fields,
                returnGeometry: "true",
                outSR: "4326",
                resultOffset: offset.toString(),
                resultRecordCount: pageSize.toString(),
                f: "geojson"
            });

            const url = baseUrl + "?" + params.toString();

            console.log("Downloading records starting at:", offset);

            const response = await fetch(url);

            if (!response.ok) {
                throw new Error(
                    "Boston GIS returned HTTP " + response.status
                );
            }

            const data = await response.json();

            if (data.error) {
                throw new Error(data.error.message);
            }

            const features = data.features || [];

            if (features.length === 0) {
                break;
            }

            allMeters.push(...features);

            console.log(
                "Meters downloaded so far:",
                allMeters.length
            );

            offset += features.length;

            if (features.length < pageSize) {
                break;
            }
        }

        if (allMeters.length === 0) {
            throw new Error("No parking meter records were downloaded.");
        }

        const geoJson = {
            type: "FeatureCollection",
            features: allMeters
        };

        const outputDirectory = path.join(
            __dirname,
            "meters"
        );

        const outputFile = path.join(
            outputDirectory,
            "parking-meters.geojson"
        );

        fs.mkdirSync(outputDirectory, { recursive: true });

        fs.writeFileSync(
            outputFile,
            JSON.stringify(geoJson, null, 2),
            "utf8"
        );

        console.log("--------------------------------");
        console.log("Parking meter update completed!");
        console.log("Total meters:", allMeters.length);
        console.log("Saved to:", outputFile);
        console.log("--------------------------------");

    } catch (error) {

        console.error("Parking meter update failed:");
        console.error(error);

    }
}

updateParkingMeters();

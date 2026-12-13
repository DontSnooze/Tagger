
import json
import random

with open("parking_meters.geojson", "r") as file:
    data = json.load(file)

features = data["features"]

print("Total meters:", len(features))
print("\nSAMPLE PARKING POLICIES:\n")

seen = set()
samples = []

for meter in features:
    props = meter["properties"]

    policy = props.get("PAY_POLICY")
    free = props.get("PARK_NO_PAY")

    key = (policy, free)

    if key not in seen:
        seen.add(key)
        samples.append((policy, free))

# Show up to 20 different schedule combinations
for i, (policy, free) in enumerate(samples[:29], 1):
    print(f"\n--- Example {i} ---")
    print("PAY_POLICY:", policy)
    print("PARK_NO_PAY:", free)

print("\nUnique schedule combinations:", len(samples))

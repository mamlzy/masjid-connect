# Place and photo data sources: OpenStreetMap, Wikimedia Commons and the community, not Google Places or SIMAS

Places are imported from OpenStreetMap (`amenity=place_of_worship` + `religion=muslim`, from the Geofabrik Indonesia extract, updated monthly, with ODbL attribution). Archive Photos are taken from Wikimedia Commons, and the rest are Community Photos uploaded by Users. Corrections from Users win over OSM data on re-import.

The committed kabupaten/kota list (`packages/db/src/city-list.ts`) comes from the same extract and licence, so the city search shows the OpenStreetMap attribution too.

## Considered Options

- **Google Places (mosque photos & data)**: the Google Maps Platform terms forbid showing Places content on a non-Google map (§3.2.3(e)) and forbid storing/caching that content (§3.2.3(a)(b)). Photos are also paid after 1,000 requests/month. Rejected.
- **SIMAS Kemenag** (the Ministry of Religious Affairs' mosque registry): its data is more complete (~317 thousand mosques), but there is no open licence for reuse. Rejected unless Kemenag later gives written permission.

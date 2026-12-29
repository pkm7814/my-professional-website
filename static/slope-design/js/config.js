/* Settings you may edit. Nothing else needs changing to go live. */
window.RSS_CONFIG = {
  // Paste a Google Maps JavaScript API key here to switch the map to Google Maps.
  // The key is visible to visitors, so restrict it by website address in Google Cloud first.
  googleMapsKey: "",
  // Live services. Leave "" to use the sources below. Each must answer
  // GET <url>?lat=..&lon=..&state=..&district=.. with JSON {value, note, sourceId} (see README).
  endpoints: { soil: "", geology: "", water: "", rain: "", cover: "", seismic: "" },
  // Public map services read at the pin. Each host must also be listed in connect-src in index.html.
  services: {
    soil: "https://rest.isric.org/soilgrids/v2.0",
    geology: "https://livingatlas.esri.in/server1/rest/services/Geology/Geology/MapServer/0",
    landform: "https://livingatlas.esri.in/server1/rest/services/Geology/Geomorphology/MapServer/0",
    cover: "https://bhuvan-vec2.nrsc.gov.in/bhuvan/wms",
    cover2: "https://ic.imagery1.arcgis.com/arcgis/rest/services/Sentinel2_10m_LandCover/ImageServer",
    rain: "https://power.larc.nasa.gov/api/temporal/climatology/point"
  },
  elevationUrl: "https://api.open-meteo.com/v1/elevation",
  terrainUrl: "https://s3.amazonaws.com/elevation-tiles-prod/terrarium",
  timeoutMs: 8000
};

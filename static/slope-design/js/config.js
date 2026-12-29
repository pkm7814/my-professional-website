/* Settings you may edit. Nothing else needs changing to go live. */
window.RSS_CONFIG = {
  // Paste a Google Maps JavaScript API key here to switch the map to Google Maps.
  // The key is visible to visitors, so restrict it by website address in Google Cloud first.
  googleMapsKey: "",
  // Live services. Leave "" to use the bundled dataset. Each must answer
  // GET <url>?lat=..&lon=..&state=..&district=.. with JSON {value, note, sourceId} (see README).
  endpoints: { soil: "", geology: "", water: "", rain: "", cover: "", seismic: "" },
  elevationUrl: "https://api.open-meteo.com/v1/elevation",
  terrainUrl: "https://s3.amazonaws.com/elevation-tiles-prod/terrarium",
  timeoutMs: 8000
};

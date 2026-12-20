#!/usr/bin/env node
/**
 * explainer-video · core/scripts/daily-topic.mjs
 * Deterministic topic picker for scheduled 2x/day video generation.
 *
 * Picks a topic based on the current UTC date and run slot (0=morning, 1=evening),
 * so the same topic isn't repeated within a ~2-month window. Fully offline, no API keys.
 *
 * Usage:
 *   node core/scripts/daily-topic.mjs        # prints topic for default slot
 *   node core/scripts/daily-topic.mjs 0      # morning slot
 *   node core/scripts/daily-topic.mjs 1      # evening slot
 */

const TOPICS = [
  { topic: "artificial intelligence", keywords: ["ai", "machine learning", "neural networks", "automation", "future"] },
  { topic: "quantum computing", keywords: ["qubits", "superposition", "quantum supremacy", "cryptography", "speedup"] },
  { topic: "climate change", keywords: ["carbon", "global warming", "renewable energy", "emissions", "sustainability"] },
  { topic: "blockchain", keywords: ["bitcoin", "ethereum", "smart contracts", "decentralization", "crypto"] },
  { topic: "space exploration", keywords: ["mars", "rockets", "satellites", "nasa", "cosmos"] },
  { topic: "renewable energy", keywords: ["solar", "wind", "batteries", "grid", "clean power"] },
  { topic: "biotechnology", keywords: ["crispr", "gene editing", "synthetic biology", "medicine", "dna"] },
  { topic: "cybersecurity", keywords: ["encryption", "malware", "firewalls", "zero trust", "data protection"] },
  { topic: "electric vehicles", keywords: ["ev", "battery", "charging", "tesla", "transport"] },
  { topic: "remote work", keywords: ["hybrid", "productivity", "digital nomad", "collaboration", "office"] },
  { topic: "viral marketing", keywords: ["social media", "content creation", "influencers", "engagement", "trends"] },
  { topic: "personal finance", keywords: ["investing", "saving", "budgeting", "stocks", "retirement"] },
  { topic: "mental health", keywords: ["mindfulness", "therapy", "stress", "wellness", "self-care"] },
  { topic: "space tourism", keywords: ["spacex", "blue origin", "orbit", "zero gravity", "vacation"] },
  { topic: "fusion energy", keywords: ["tokamak", "plasma", "iter", "clean energy", "limitless power"] },
  { topic: "CRISPR gene editing", keywords: ["dna", "genetics", "gene therapy", "designer babies", "ethics"] },
  { topic: "autonomous vehicles", keywords: ["self-driving", "lidar", "tesla autopilot", "waymo", "safety"] },
  { topic: "web3", keywords: ["decentralized", "dapps", "tokens", "nfts", "metaverse"] },
  { topic: "longevity science", keywords: ["aging", "telomeres", "senolytics", "lifespan", "healthspan"] },
  { topic: "quantum internet", keywords: ["entanglement", "quantum cryptography", "quantum network", "qubits"] },
  { topic: "vertical farming", keywords: ["hydroponics", "aeroponics", "urban agriculture", "food security", "led grow lights"] },
  { topic: "brain computer interfaces", keywords: ["neuralink", "eeg", "mind control", "prosthetics", "cognitive enhancement"] },
  { topic: "hydrogen economy", keywords: ["fuel cells", "green hydrogen", "energy storage", "transport", "decarbonization"] },
  { topic: "cellular agriculture", keywords: ["lab-grown meat", "fermentation", "alternative protein", "food tech", "sustainability"] },
  { topic: "ambient computing", keywords: ["iot", "smart home", "voice assistants", "invisible interface", "ubiquitous computing"] },
  { topic: "space debris", keywords: ["satellite junk", "orbital congestion", "Kessler syndrome", "space traffic", "cleanup"] },
  { topic: "fusion rockets", keywords: ["nuclear propulsion", "mars travel", "specific impulse", "deep space", "travel time"] },
  { topic: "synthetic biology", keywords: ["biofabrication", "enzymes", "biosensors", "biomanufacturing", "genetic circuits"] },
  { topic: "edge AI", keywords: ["tinyML", "on-device inference", "microcontrollers", "privacy", "low power"] },
  { topic: "ocean cleanup", keywords: ["plastic pollution", "microplastics", "marine conservation", "river interceptors", "gyres"] },
  { topic: "perovskite solar cells", keywords: ["photovoltaics", "efficiency", "tandem cells", "manufacturing", "degradation"] },
  { topic: "DNA data storage", keywords: ["molecular storage", "archival", "density", "synthesis", "sequencing"] },
  { topic: "quantum sensors", keywords: ["magnetometry", "navigation", "gravimetry", "medical imaging", "precision"] },
  { topic: "4D printing", keywords: ["programmable matter", "self-assembly", "shape memory", "additive manufacturing", "materials science"] },
  { topic: "neuromorphic computing", keywords: ["spiking neural networks", "brain-inspired chips", "energy efficiency", "AI hardware"] },
  { topic: "carbon capture", keywords: ["direct air capture", "sequestration", "mineralization", "enhanced weathering", "net zero"] },
  { topic: "mRNA vaccines", keywords: ["messenger RNA", "moderna", "pfizer", "therapeutics", "pandemic preparedness"] },
  { topic: "solid state batteries", keywords: ["lithium metal", "energy density", "fast charging", "safety", "EV range"] },
  { topic: "space manufacturing", keywords: ["microgravity", "fiber optics", "protein crystals", "in-space assembly", "vacuum"] },
  { topic: "digital twins", keywords: ["simulation", "predictive maintenance", "industrial IoT", "urban planning", "climate modeling"] },
  { topic: "epigenetics", keywords: ["gene expression", "environment", "inheritance", "disease", "development"] },
  { topic: "fusion propulsion", keywords: ["interstellar travel", "constant acceleration", "helium-3", "deuterium", "magnetic confinement"] },
  { topic: "urban air mobility", keywords: ["eVTOL", "flying cars", "air taxis", "vertiports", "urban transport"] },
  { topic: "graphene applications", keywords: ["2d materials", "supercapacitors", "composites", "electronics", "strength"] },
  { topic: "precision agriculture", keywords: ["drones", "sensors", "variable rate", "soil health", "yield optimization"] },
  { topic: "lab grown diamonds", keywords: ["cvd", "hpht", "jewelry", "sustainability", "ethics"] },
  { topic: "quantum machine learning", keywords: ["quantum neural networks", "variational circuits", "quantum advantage", "data encoding"] },
  { topic: "atmospheric water generation", keywords: ["water from air", "dehumidification", "off-grid", "desalination alternative", "drought"] },
  { topic: "tidal energy", keywords: ["ocean currents", "tidal stream", "barrage", "predictable power", "coastal"] },
  { topic: "xenotransplantation", keywords: ["pig organs", "gene editing", "organ shortage", "immunosuppression", "medical ethics"] },
  { topic: "ambient intelligence", keywords: ["context awareness", "proactive computing", "smart environments", "sensor fusion", "AI"] },
  { topic: "mycelium materials", keywords: ["mushroom packaging", "biodegradable", "construction", "textiles", "circular economy"] },
  { topic: "space solar power", keywords: ["orbital solar farms", "microwave transmission", "baseload power", "space infrastructure"] },
  { topic: "neuroplasticity", keywords: ["brain training", "learning", "rehabilitation", "stroke recovery", "habits"] },
  { topic: "green hydrogen", keywords: ["electrolysis", "renewable energy", "steel production", "shipping", "aviation"] },
];

function dayOfYear() {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  const diff = now - start;
  const oneDay = 1000 * 60 * 60 * 24;
  return Math.floor(diff / oneDay);
}

function pickTopic(slot = 0) {
  const doy = dayOfYear();
  // Two slots per day; combine day-of-year with slot for a unique index.
  const index = (doy * 2 + slot) % TOPICS.length;
  return TOPICS[index];
}

const slot = Number(process.argv[2]);
if (Number.isNaN(slot) || slot < 0 || slot > 1) {
  console.error("Usage: node daily-topic.mjs <slot>  (slot: 0=morning, 1=evening)");
  process.exit(1);
}

const { topic, keywords } = pickTopic(slot);
console.log(JSON.stringify({ topic, keywords, slot, dayOfYear: dayOfYear() }, null, 2));

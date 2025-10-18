// Global variables
let map;
let userMarker;
let doctorMarkers = [];
let currentLocation = null;

// Default fallback location: Prayagraj, India
const FALLBACK_LOCATION = {
    lat: 25.4358,
    lng: 81.8463
};

// Initialize map when page loads
document.addEventListener('DOMContentLoaded', function() {
    initMap();
});

// Initialize the map with OpenStreetMap tiles
function initMap() {
    // Start with fallback location
    map = L.map('map').setView([FALLBACK_LOCATION.lat, FALLBACK_LOCATION.lng], 13);
    
    // Add OpenStreetMap tiles
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);
    
    showStatus('Map loaded. Click "Get My Location" to find nearby doctors.', 'info');
}

// Get user's current location
function getCurrentLocation() {
    showStatus('Requesting location permission...', 'loading');
    
    if (!navigator.geolocation) {
        showStatus('Geolocation is not supported by this browser. Using default location.', 'error');
        useFallbackLocation();
        return;
    }

    navigator.geolocation.getCurrentPosition(
        onLocationSuccess,
        onLocationError,
        {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 300000 // 5 minutes
        }
    );
}

// Handle successful location retrieval
function onLocationSuccess(position) {
    const lat = position.coords.latitude;
    const lng = position.coords.longitude;
    
    currentLocation = { lat, lng };
    
    // Clear previous markers
    clearMap();
    
    // Update map center
    map.setView([lat, lng], 14);
    
    // Add user marker with green color
    userMarker = L.marker([lat, lng], {
        icon: L.divIcon({
            className: 'user-location-marker',
            html: '<div style="background-color: #22c55e; width: 24px; height: 24px; border-radius: 50%; border: 3px solid white; box-shadow: 0 2px 8px rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center; font-size: 12px;">📍</div>',
            iconSize: [24, 24],
            iconAnchor: [12, 12]
        })
    }).addTo(map);
    
    userMarker.bindPopup('<div class="popup-title">📍 You are here</div>').openPopup();
    
    // Add radius circle (5km)
    L.circle([lat, lng], {
        color: '#22c55e',
        fillColor: '#22c55e',
        fillOpacity: 0.1,
        radius: 5000 // 5km in meters
    }).addTo(map);
    
    showStatus('Fetching nearby doctors...', 'loading');
    
    // Fetch nearby healthcare facilities
    fetchNearbyDoctors(lat, lng);
}

// Handle location error
function onLocationError(error) {
    let errorMessage = 'Unable to retrieve your location. ';
    
    switch(error.code) {
        case error.PERMISSION_DENIED:
            errorMessage += 'Location access denied. ';
            break;
        case error.POSITION_UNAVAILABLE:
            errorMessage += 'Location information unavailable. ';
            break;
        case error.TIMEOUT:
            errorMessage += 'Location request timed out. ';
            break;
    }
    
    errorMessage += 'Using default location (Prayagraj, India).';
    showStatus(errorMessage, 'error');
    
    // Use fallback location
    useFallbackLocation();
}

// Use fallback location (Prayagraj, India)
function useFallbackLocation() {
    currentLocation = FALLBACK_LOCATION;
    
    // Clear previous markers
    clearMap();
    
    // Update map center
    map.setView([FALLBACK_LOCATION.lat, FALLBACK_LOCATION.lng], 13);
    
    // Add user marker
    userMarker = L.marker([FALLBACK_LOCATION.lat, FALLBACK_LOCATION.lng], {
        icon: L.divIcon({
            className: 'user-location-marker',
            html: '<div style="background-color: #22c55e; width: 24px; height: 24px; border-radius: 50%; border: 3px solid white; box-shadow: 0 2px 8px rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center; font-size: 12px;">📍</div>',
            iconSize: [24, 24],
            iconAnchor: [12, 12]
        })
    }).addTo(map);
    
    userMarker.bindPopup('<div class="popup-title">📍 You are here (Prayagraj, India)</div>').openPopup();
    
    // Add radius circle
    L.circle([FALLBACK_LOCATION.lat, FALLBACK_LOCATION.lng], {
        color: '#22c55e',
        fillColor: '#22c55e',
        fillOpacity: 0.1,
        radius: 5000 // 5km in meters
    }).addTo(map);
    
    showStatus('Fetching nearby doctors...', 'loading');
    
    // Fetch nearby healthcare facilities
    fetchNearbyDoctors(FALLBACK_LOCATION.lat, FALLBACK_LOCATION.lng);
}

// Fetch nearby doctors using Overpass API
async function fetchNearbyDoctors(lat, lng) {
    try {
        // Overpass API query for healthcare facilities within 5km
        const overpassQuery = `
            [out:json][timeout:25];
            (
              node["amenity"~"^(hospital|clinic|doctors|pharmacy)$"](around:5000,${lat},${lng});
              way["amenity"~"^(hospital|clinic|doctors|pharmacy)$"](around:5000,${lat},${lng});
              relation["amenity"~"^(hospital|clinic|doctors|pharmacy)$"](around:5000,${lat},${lng});
            );
            out center;
        `;
        
        const response = await fetch('https://overpass-api.de/api/interpreter', {
            method: 'POST',
            body: overpassQuery,
            headers: {
                'Content-Type': 'text/plain'
            }
        });
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (data.elements && data.elements.length > 0) {
            displayDoctors(data.elements, lat, lng);
            showStatus(`Found ${data.elements.length} nearby healthcare facilities!`, 'success');
        } else {
            // Fallback to Nominatim search if Overpass returns no results
            await searchWithNominatim(lat, lng);
        }
        
    } catch (error) {
        console.error('Overpass API error:', error);
        showStatus('Error fetching from Overpass API. Trying alternative search...', 'loading');
        
        // Fallback to Nominatim search
        await searchWithNominatim(lat, lng);
    }
}

// Fallback search using Nominatim API
async function searchWithNominatim(lat, lng) {
    try {
        const searchTerms = ['hospital', 'clinic', 'doctor', 'medical center', 'health center'];
        let allResults = [];
        
        for (const term of searchTerms) {
            const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(term)}&bounded=1&viewbox=${lng-0.05},${lat+0.05},${lng+0.05},${lat-0.05}&limit=5`;
            
            const response = await fetch(url, {
                headers: {
                    'User-Agent': 'MindfulMe-DoctorFinder/1.0'
                }
            });
            
            if (response.ok) {
                const data = await response.json();
                allResults = allResults.concat(data);
            }
        }
        
        if (allResults.length > 0) {
            // Remove duplicates based on coordinates
            const uniqueResults = allResults.filter((result, index, self) => 
                index === self.findIndex(r => r.lat === result.lat && r.lon === result.lon)
            );
            
            displayDoctorsFromNominatim(uniqueResults.slice(0, 20), lat, lng);
            showStatus(`Found ${uniqueResults.length} nearby healthcare facilities!`, 'success');
        } else {
            showStatus('No healthcare facilities found nearby. Try a different location.', 'error');
            updateResultsContainer('No healthcare facilities found in the area. Please try a different location or check if you\'re in a populated area.');
        }
        
    } catch (error) {
        console.error('Nominatim search error:', error);
        showStatus('Error searching for healthcare facilities. Please try again.', 'error');
        updateResultsContainer('Error occurred while searching. Please try again.');
    }
}

// Display doctors from Overpass API results
function displayDoctors(elements, userLat, userLng) {
    const resultsContainer = document.getElementById('results-container');
    let resultsHTML = '';
    
    // Sort by distance
    const sortedElements = elements
        .map(element => {
            const lat = element.lat || element.center?.lat;
            const lng = element.lon || element.center?.lon;
            if (lat && lng) {
                const distance = calculateDistance(userLat, userLng, lat, lng);
                return { ...element, distance };
            }
            return null;
        })
        .filter(element => element !== null)
        .sort((a, b) => a.distance - b.distance);
    
    sortedElements.forEach((element, index) => {
        const lat = element.lat || element.center?.lat;
        const lng = element.lon || element.center?.lon;
        const name = element.tags?.name || element.tags?.brand || 'Healthcare Facility';
        const amenity = element.tags?.amenity || 'healthcare';
        const address = element.tags?.['addr:full'] || element.tags?.['addr:street'] || 'Address not available';
        
        // Add marker to map
        const marker = L.marker([lat, lng], {
            icon: L.divIcon({
                className: 'doctor-marker',
                html: `<div style="background-color: #667eea; width: 18px; height: 18px; border-radius: 50%; border: 2px solid white; box-shadow: 0 2px 6px rgba(0,0,0,0.3);"></div>`,
                iconSize: [18, 18],
                iconAnchor: [9, 9]
            })
        }).addTo(map);
        
        const popupContent = `
            <div class="popup-title">${name}</div>
            <div class="popup-address">${address}</div>
            <div class="popup-type">${getAmenityType(amenity)}</div>
        `;
        
        marker.bindPopup(popupContent);
        doctorMarkers.push(marker);
        
        // Add to results list
        resultsHTML += `
            <div class="doctor-card">
                <div class="doctor-name">${name}</div>
                <div class="doctor-address">📍 ${address}</div>
                <div class="doctor-type">${getAmenityType(amenity)}</div>
            </div>
        `;
    });
    
    updateResultsContainer(resultsHTML || 'No healthcare facilities found in the area.');
}

// Display doctors from Nominatim API results
function displayDoctorsFromNominatim(results, userLat, userLng) {
    const resultsContainer = document.getElementById('results-container');
    let resultsHTML = '';
    
    // Sort by distance
    const sortedResults = results
        .map(result => {
            const distance = calculateDistance(userLat, userLng, parseFloat(result.lat), parseFloat(result.lon));
            return { ...result, distance };
        })
        .sort((a, b) => a.distance - b.distance);
    
    sortedResults.forEach((result, index) => {
        const lat = parseFloat(result.lat);
        const lng = parseFloat(result.lon);
        const name = result.display_name.split(',')[0] || 'Healthcare Facility';
        const address = result.display_name;
        
        // Add marker to map
        const marker = L.marker([lat, lng], {
            icon: L.divIcon({
                className: 'doctor-marker',
                html: `<div style="background-color: #667eea; width: 18px; height: 18px; border-radius: 50%; border: 2px solid white; box-shadow: 0 2px 6px rgba(0,0,0,0.3);"></div>`,
                iconSize: [18, 18],
                iconAnchor: [9, 9]
            })
        }).addTo(map);
        
        const popupContent = `
            <div class="popup-title">${name}</div>
            <div class="popup-address">${address}</div>
            <div class="popup-type">Healthcare Facility</div>
        `;
        
        marker.bindPopup(popupContent);
        doctorMarkers.push(marker);
        
        // Add to results list
        resultsHTML += `
            <div class="doctor-card">
                <div class="doctor-name">${name}</div>
                <div class="doctor-address">📍 ${address}</div>
                <div class="doctor-type">Healthcare Facility</div>
            </div>
        `;
    });
    
    updateResultsContainer(resultsHTML || 'No healthcare facilities found in the area.');
}

// Get amenity type display name
function getAmenityType(amenity) {
    const types = {
        'hospital': 'Hospital',
        'clinic': 'Clinic',
        'doctors': 'Doctor',
        'pharmacy': 'Pharmacy',
        'dentist': 'Dentist',
        'veterinary': 'Veterinary'
    };
    return types[amenity] || 'Healthcare Facility';
}

// Calculate distance between two coordinates (Haversine formula)
function calculateDistance(lat1, lng1, lat2, lng2) {
    const R = 6371; // Earth's radius in kilometers
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLng/2) * Math.sin(dLng/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
}

// Clear all markers from map
function clearMap() {
    if (userMarker) {
        map.removeLayer(userMarker);
        userMarker = null;
    }
    
    doctorMarkers.forEach(marker => {
        map.removeLayer(marker);
    });
    doctorMarkers = [];
    
    // Remove radius circles
    map.eachLayer(layer => {
        if (layer instanceof L.Circle) {
            map.removeLayer(layer);
        }
    });
    
    updateResultsContainer('<p style="text-align: center; color: #6b7280; font-style: italic;">Click "Get My Location" to find nearby doctors and healthcare facilities</p>');
    showStatus('Map cleared', 'info');
}

// Show status message
function showStatus(message, type) {
    const statusDiv = document.getElementById('status-message');
    let statusClass = 'status-message';
    
    if (type === 'loading') {
        statusClass += ' status-loading';
        message = `<span class="loading-spinner"></span>${message}`;
    } else if (type === 'success') {
        statusClass += ' status-success';
    } else if (type === 'error') {
        statusClass += ' status-error';
    }
    
    statusDiv.innerHTML = message;
    statusDiv.className = statusClass;
}

// Update results container
function updateResultsContainer(content) {
    const resultsContainer = document.getElementById('results-container');
    resultsContainer.innerHTML = content;
}

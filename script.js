document.addEventListener('DOMContentLoaded', () => {
    if (window.dashboardData) {
        initializeDashboard(window.dashboardData);
    } else {
        console.error('Data not found. Ensure data.js is loaded.');
    }
});

function initializeDashboard(data) {
    // 1. Update KPIs
    updateKPIs(data.summary);
    
    // 2. Initialize Map
    initMap(data);
    
    // 3. Initialize Charts
    initTrendChart(data.summary.by_year);
    initMineralChart(data.summary.by_mineral);
    initCountryChart(data.summary.by_country);
    
    // 4. Initialize Sankey Diagram
    initSankeyChart(data.top_projects);
    
    // 5. Initialize Table
    initTable(data.top_projects);
}

function updateKPIs(summary) {
    document.getElementById('total-amount').textContent = `$${(summary.total_amount / 1e6).toFixed(2)} M`;
    document.getElementById('total-count').textContent = summary.count.toLocaleString();
    document.getElementById('country-count').textContent = Object.keys(summary.by_country).length;
    document.getElementById('mineral-count').textContent = Object.keys(summary.by_mineral).length;
}

const US_STATE_COORDS = {
    Texas: [31.9686, -99.9018],
    California: [36.7783, -119.4179],
    Florida: [27.6648, -81.5158],
    Georgia: [32.1574, -82.9071],
    'New York': [40.7128, -74.0060],
    Arizona: [34.0489, -111.0937],
    Washington: [47.7511, -120.7401],
    Illinois: [40.6331, -89.3985],
    Pennsylvania: [41.2033, -77.1945],
    Ohio: [40.4173, -82.9071],
    Michigan: [44.3148, -85.6024],
    Minnesota: [46.7296, -94.6859],
    Montana: [46.8797, -110.3626],
    Maryland: [39.0458, -76.6413],
    'North Carolina': [35.7596, -79.0193],
    Virginia: [37.4316, -78.6569],
    Alabama: [32.3182, -86.9023],
    Nevada: [38.8026, -116.4194],
    Utah: [39.321, -111.0937],
    Colorado: [39.5501, -105.7821],
    Louisiana: [30.9843, -91.9623],
    Massachusetts: [42.4072, -71.3824],
    Indiana: [40.2672, -86.1349],
    Tennessee: [35.5175, -86.5804],
    'New Jersey': [40.0583, -74.4057]
};

function hasValidCoords(coords) {
    return Array.isArray(coords)
        && coords.length === 2
        && Number.isFinite(coords[0])
        && Number.isFinite(coords[1])
        && !(coords[0] === 0 && coords[1] === 0);
}

function normalizeStateName(state) {
    return typeof state === 'string' ? state.trim() : '';
}

function resolveProjectLocation(project, country, countryCoords) {
    if (hasValidCoords(project.city_coords)) {
        return {
            key: `city:${project.city_coords[0]},${project.city_coords[1]}`,
            coords: project.city_coords,
            name: project.city_name || country,
            precision: 'city'
        };
    }

    const exporterState = normalizeStateName(project.exporter_state);
    if (project.orig_country === 'United States' && US_STATE_COORDS[exporterState]) {
        return {
            key: `state:${exporterState}`,
            coords: US_STATE_COORDS[exporterState],
            name: exporterState,
            precision: 'state'
        };
    }

    if (hasValidCoords(countryCoords)) {
        return {
            key: `country:${country}`,
            coords: countryCoords,
            name: `${country}（精确位置缺失）`,
            precision: 'country'
        };
    }

    return null;
}

function initMap(data) {
    const mapContainer = document.getElementById('map-section');
    const mapDiv = document.getElementById('map');
    
    // Map maximizing logic
    const expandBtn = mapContainer.querySelector('.fa-expand-alt');
    let isFullscreen = false;
    expandBtn.addEventListener('click', () => {
        isFullscreen = !isFullscreen;
        if (isFullscreen) {
            mapContainer.classList.add('fullscreen');
            expandBtn.classList.replace('fa-expand-alt', 'fa-compress-alt');
        } else {
            mapContainer.classList.remove('fullscreen');
            expandBtn.classList.replace('fa-compress-alt', 'fa-expand-alt');
        }
        setTimeout(() => map.invalidateSize(), 300);
    });

    const map = L.map('map', {
        center: [20, 0],
        zoom: 2,
        zoomControl: false,
        attributionControl: false
    });

    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        maxZoom: 19
    }).addTo(map);

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    // Group projects by country
    const countryProjects = {};
    data.top_projects.forEach(p => {
        const c = p.country;
        if (!countryProjects[c]) countryProjects[c] = [];
        countryProjects[c].push(p);
    });

    // Layer for country markers (circles + labels)
    const countryMarkersLayer = L.layerGroup().addTo(map);

    // City-level markers layer (hidden initially)
    const cityMarkersLayer = L.layerGroup().addTo(map);

    // Create country-level circles
    Object.entries(countryProjects).forEach(([country, projects]) => {
        const coords = data.country_coords[country];
        if (!coords || (coords[0] === 0 && coords[1] === 0)) return;

        const totalAmount = projects.reduce((s, p) => s + p.amount, 0);
        const projectCount = projects.length;
        const uniqueEntities = new Set(projects.map(p => p.borrower && p.borrower !== '未知' ? p.borrower : p.exporter)).size;
        const radius = Math.max(8, Math.min(25, Math.log10(totalAmount + 1) * 3));

        // Country circle
        const circle = L.circleMarker(coords, {
            radius: radius,
            fillColor: '#38bdf8',
            color: '#38bdf8',
            weight: 2,
            opacity: 0.9,
            fillOpacity: 0.35
        }).addTo(countryMarkersLayer);

        // Label on circle showing unique entity count
        const countIcon = L.divIcon({
            className: 'country-count-label',
            html: `<div style="
                background:rgba(56,189,248,0.9);
                color:#fff;
                font-size:11px;
                font-weight:700;
                width:22px; height:22px;
                border-radius:50%;
                display:flex; align-items:center; justify-content:center;
                border:2px solid #0f172a;
                font-family:Inter,sans-serif;
                box-shadow:0 0 8px rgba(56,189,248,0.5);
            ">${uniqueEntities}</div>`,
            iconSize: [22, 22],
            iconAnchor: [11, 11]
        });
        L.marker(coords, { icon: countIcon, interactive: false }).addTo(countryMarkersLayer);

        // Country circle tooltip (hover)
        circle.bindTooltip(`
            <div style="text-align:center; min-width:150px;">
                <b style="font-size:1.1em;">${country}</b><br/>
                <span style="color:#38bdf8; font-weight:bold;">授权总额: $${(totalAmount/1e6).toFixed(2)} M</span><br/>
                <span style="color:#94a3b8;">涉及 ${uniqueEntities} 家实体 / ${projectCount} 个项目</span><br/>
                <span style="color:#4ade80; font-size:0.85em;">🖱 点击圆圈下钻至城市级别</span>
            </div>
        `, { direction: 'top', className: 'dark-tooltip' });

        // Click to drill down
        circle.on('click', () => {
            cityMarkersLayer.clearLayers();
            // Hide country level markers
            map.removeLayer(countryMarkersLayer);

            // Group projects by city coordinates
            const cityGroups = {};
            projects.forEach(p => {
                const location = resolveProjectLocation(p, country, coords);
                if (!location) return;

                if (!cityGroups[location.key]) {
                    cityGroups[location.key] = {
                        coords: location.coords,
                        cityName: location.name,
                        precision: location.precision,
                        projects: []
                    };
                }
                cityGroups[location.key].projects.push(p);
            });

            Object.values(cityGroups).forEach(group => {
                const markerCoords = group.coords;
                const cityName = group.cityName;
                const cityProjects = group.projects;
                const precisionLabel = group.precision === 'city'
                    ? ''
                    : `<div style="margin-top:4px; color:#fbbf24; font-size:0.8em;">${group.precision === 'state' ? '州级回退定位' : '仅国家级定位'}</div>`;

                const cityMarker = L.circleMarker(markerCoords, {
                    radius: 7,
                    fillColor: '#fb923c',
                    color: '#fb923c',
                    weight: 1.5,
                    opacity: 0.9,
                    fillOpacity: 0.6
                }).addTo(cityMarkersLayer);

                // Build detailed popup content
                let popupHtml = `<div style="min-width:320px; max-height:400px; overflow-y:auto; font-size:0.85em; line-height:1.6;">
                    <div style="text-align:center; border-bottom:1px solid rgba(148,163,184,0.3); padding-bottom:8px; margin-bottom:8px;">
                        <b style="font-size:1.1em; color:#fb923c;">📍 ${cityName}</b><br/>
                        <span style="color:#94a3b8;">${country} · ${cityProjects.length} 个项目</span>
                    </div>`;

                if (precisionLabel) {
                    popupHtml += precisionLabel;
                }

                cityProjects.forEach((p, idx) => {
                    popupHtml += `
                    <div style="padding:8px 0; ${idx > 0 ? 'border-top:1px solid rgba(148,163,184,0.15);' : ''}">
                        <div style="color:#38bdf8; font-weight:bold;">💰 $${(p.amount/1e6).toFixed(2)} M（已放款: $${(p.disbursed/1e6).toFixed(2)} M）</div>
                        <div>📅 <b>财年:</b> ${p.year} &nbsp; 🏷 <b>矿种:</b> <span style="color:#4ade80;">${p.minerals.join(', ')}</span></div>
                        <div>🏭 <b>出口方:</b> ${p.exporter}</div>
                        <div>🏢 <b>借款方:</b> ${p.borrower}</div>
                        <div>🏦 <b>发贷方:</b> ${p.lender || 'N/A'}</div>
                        <div>🛡️ <b>担保方:</b> ${p.psor || 'N/A'}</div>
                        <div>📋 <b>申请人:</b> ${p.applicant || 'N/A'}</div>
                        <div>📝 <b>产品:</b> ${p.description}</div>
                    </div>`;
                });
                popupHtml += '</div>';

                cityMarker.bindPopup(popupHtml, { maxWidth: 400, maxHeight: 420 });
            });

            // Zoom to the country
            map.setView(coords, 5, { animate: true });
        });
    });

    // Add a "reset zoom" button
    const resetBtn = L.control({ position: 'bottomright' });
    resetBtn.onAdd = () => {
        const div = L.DomUtil.create('div', 'leaflet-bar');
        div.innerHTML = `<a href="#" title="重置视图" style="
            display:flex; align-items:center; justify-content:center;
            width:30px; height:30px; background:#1e293b;
            color:#38bdf8; font-size:14px; text-decoration:none;
            border:1px solid rgba(148,163,184,0.3);
        "><i class="fas fa-globe"></i></a>`;
        div.onclick = (e) => {
            e.preventDefault();
            cityMarkersLayer.clearLayers();
            // Restore country level markers
            if (!map.hasLayer(countryMarkersLayer)) {
                map.addLayer(countryMarkersLayer);
            }
            map.setView([20, 0], 2, { animate: true });
        };
        return div;
    };
    resetBtn.addTo(map);

    // Auto-switch layers based on zoom level
    map.on('zoomend', () => {
        const currentZoom = map.getZoom();
        if (currentZoom < 4) {
            // Restore country markers if zoomed out
            if (!map.hasLayer(countryMarkersLayer)) {
                map.addLayer(countryMarkersLayer);
                cityMarkersLayer.clearLayers();
            }
        } else if (currentZoom >= 5) {
            // High zoom - ensure we are in drill-down mode if desired 
            // (or let click handle it, but here we hide country markers if they are still visible)
            // Optional: map.removeLayer(countryMarkersLayer);
        }
    });
}

function initTrendChart(byYear) {
    Chart.register(ChartDataLabels);

    const ctx = document.getElementById('trendChart').getContext('2d');
    const sortedYears = Object.keys(byYear).sort();
    
    new Chart(ctx, {
        type: 'line',
        data: {
            labels: sortedYears,
            datasets: [{
                label: '授权金额',
                data: sortedYears.map(y => byYear[y] / 1e6),
                borderColor: '#38bdf8',
                backgroundColor: 'rgba(56, 189, 248, 0.1)',
                borderWidth: 2,
                fill: true,
                tension: 0.4
            }]
        },
        options: {
            layout: { padding: { top: 20 } },
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                datalabels: {
                    display: true,
                    align: 'top',
                    color: '#38bdf8',
                    font: { weight: 'bold', size: 11 },
                    formatter: (val) => val.toFixed(1)
                }
            },
            scales: {
                y: { title: { display: true, text: '单位: 百万美元', color: '#94a3b8', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#94a3b8' } },
                x: { grid: { display: false }, ticks: { color: '#94a3b8' } }
            }
        }
    });
}

function initMineralChart(byMineral) {
    const chartDom = document.getElementById('mineralChart');
    // We just replace the canvas with a div for echarts
    const parent = chartDom.parentElement;
    parent.innerHTML = '<div id="echartsMineral" style="width: 100%; height: 100%;"></div>';
    
    const myChart = echarts.init(document.getElementById('echartsMineral'), 'dark');
    const sortedMinerals = Object.entries(byMineral)
        .sort((a, b) => b[1] - a[1]);

    const emData = sortedMinerals.map(m => ({ name: m[0], value: m[1] }));

    const option = {
        backgroundColor: 'transparent',
        tooltip: {
            trigger: 'item',
            formatter: '{b}: ${c} ({d}%)'
        },
        series: [
            {
                name: '矿产占比',
                type: 'pie',
                radius: ['40%', '70%'],
                center: ['50%', '50%'],
                itemStyle: {
                    borderRadius: 5,
                    borderColor: '#1e293b',
                    borderWidth: 2
                },
                color: ['#38bdf8', '#fb923c', '#4ade80', '#c084fc', '#f472b6', '#94a3b8', '#475569'],
                label: {
                    show: true,
                    formatter: '{b} {d}%',
                    color: '#f8fafc',
                    fontSize: 12
                },
                labelLine: {
                    show: true,
                    smooth: 0.2,
                    length: 10,
                    length2: 20
                },
                data: emData
            }
        ]
    };
    
    myChart.setOption(option);
    
    window.addEventListener('resize', () => {
        myChart.resize();
    });
}

function initCountryChart(byCountry) {
    const ctx = document.getElementById('countryChart').getContext('2d');
    const sortedCountries = Object.entries(byCountry)
        .filter(c => c[0] !== 'United States' && c[0] !== 'Multiple - Countries')
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);
    
    new Chart(ctx, {
        type: 'bar',
        data: {
            labels: sortedCountries.map(c => c[0]),
            datasets: [{
                label: '授权金额',
                data: sortedCountries.map(c => c[1] / 1e6),
                backgroundColor: 'rgba(56, 189, 248, 0.6)',
                borderRadius: 5
            }]
        },
        options: {
            indexAxis: 'y',
            layout: { padding: { right: 40 } },
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                datalabels: {
                    display: true,
                    align: 'right',
                    anchor: 'end',
                    color: '#38bdf8',
                    font: { size: 10 },
                    formatter: (val) => val.toFixed(1)
                }
            },
            scales: {
                x: { title: { display: true, text: '单位: 百万美元', color: '#94a3b8', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#94a3b8' } },
                y: { grid: { display: false }, ticks: { color: '#94a3b8', autoSkip: false } }
            }
        }
    });
}

function initTable(projects) {
    const tbody = document.getElementById('tableBody');
    const pagination = document.getElementById('pagination');
    let currentPage = 1;
    const itemsPerPage = 15;
    let filteredProjects = projects;

    const renderTable = (data, page) => {
        tbody.innerHTML = '';
        const start = (page - 1) * itemsPerPage;
        const end = start + itemsPerPage;
        const pageData = data.slice(start, end);

        pageData.forEach(p => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${p.year}</td>
                <td>${p.country}</td>
                <td>${p.applicant}</td>
                <td>${p.exporter_state !== '未知' ? p.exporter_state : '-'}</td>
                <td>${p.exporter}</td>
                <td>${p.lender || '-'}</td>
                <td>${p.borrower}</td>
                <td>${p.psor || '-'}</td>
                <td><span class="badge" style="background: rgba(56,189,248,0.1); border-color: var(--accent-blue);">${p.minerals.join(', ')}</span></td>
                <td class="text-right font-bold" style="color: #38bdf8;">$${p.amount.toLocaleString()}</td>
                <td class="text-right font-bold" style="color: #4ade80;">$${p.disbursed ? p.disbursed.toLocaleString() : '0'}</td>
            `;
            tbody.appendChild(tr);
        });
        
        renderPagination(data.length, page);
    };

    const renderPagination = (totalItems, page) => {
        if (!pagination) return;
        pagination.innerHTML = '';
        const totalPages = Math.ceil(totalItems / itemsPerPage);
        if (totalPages <= 1) return;
        
        // Show up to 15 pages in the pagination container to prevent overflow
        let startPage = Math.max(1, page - 7);
        let endPage = Math.min(totalPages, startPage + 14);
        if (endPage - startPage < 14) {
            startPage = Math.max(1, endPage - 14);
        }

        if (startPage > 1) {
            const btn = document.createElement('button');
            btn.textContent = '1..';
            btn.onclick = () => { currentPage = 1; renderTable(filteredProjects, currentPage); };
            pagination.appendChild(btn);
        }

        for (let i = startPage; i <= endPage; i++) {
            const btn = document.createElement('button');
            btn.textContent = i;
            if (i === page) btn.className = 'active';
            btn.onclick = () => {
                currentPage = i;
                renderTable(filteredProjects, currentPage);
            };
            pagination.appendChild(btn);
        }

        if (endPage < totalPages) {
            const btn = document.createElement('button');
            btn.textContent = '..'+totalPages;
            btn.onclick = () => { currentPage = totalPages; renderTable(filteredProjects, currentPage); };
            pagination.appendChild(btn);
        }
    };

    renderTable(filteredProjects, currentPage);

    // Search functionality
    document.getElementById('tableSearch').addEventListener('input', (e) => {
        const term = e.target.value.toLowerCase();
        filteredProjects = projects.filter(p => {
            // Global search: check all values in the project object
            return Object.values(p).some(val => {
                if (val === null || val === undefined) return false;
                if (Array.isArray(val)) return val.some(v => v.toString().toLowerCase().includes(term));
                return val.toString().toLowerCase().includes(term);
            });
        });
        currentPage = 1;
        renderTable(filteredProjects, currentPage);
    });
}

// --- Sankey Diagram (ECharts) ---
function initSankeyChart(projects) {
    const chartDom = document.getElementById('echartsSankey');
    if (!chartDom) return;
    const myChart = echarts.init(chartDom, 'dark');

    const nodesMap = new Map();
    const linksMap = new Map();

    // Helper to make names unique across columns using Zero Width Space
    const getUniqueName = (name, depth) => {
        return name + '\u200B'.repeat(depth);
    };

    const addNode = (name, depth) => {
        const uniqueName = getUniqueName(name, depth);
        if (!nodesMap.has(uniqueName)) {
            nodesMap.set(uniqueName, { 
                name: uniqueName, 
                displayName: name, // Original name for tooltips
                depth: depth 
            });
        }
    };

    const addLink = (sourceRaw, targetRaw, sourceDepth, targetDepth, value) => {
        if (!sourceRaw || !targetRaw || sourceRaw === targetRaw) return;
        const source = getUniqueName(sourceRaw, sourceDepth);
        const target = getUniqueName(targetRaw, targetDepth);
        const key = `${source}->${target}`;
        if (linksMap.has(key)) {
            linksMap.get(key).value += value;
        } else {
            linksMap.set(key, { source, target, value });
        }
    };

    projects.forEach(p => {
        const amt = p.amount || 0; 
        if (amt === 0) return;

        const lender = p.lender && p.lender !== "未知" && p.lender !== "N/A" ? p.lender : null;
        const exporter = p.exporter && p.exporter !== "未知" && p.exporter !== "N/A" ? p.exporter : null;
        const borrower = p.borrower && p.borrower !== "未知" && p.borrower !== "N/A" ? p.borrower : null;
        const psor = p.psor && p.psor !== "未知" && p.psor !== "N/A" ? p.psor : null;

        if (exporter && borrower) {
            addNode(exporter, 1);
            addNode(borrower, 2);
            addLink(exporter, borrower, 1, 2, amt);

            if (lender) {
                addNode(lender, 0);
                addLink(lender, exporter, 0, 1, amt);
            }
            if (psor && psor !== borrower) {
                addNode(psor, 3);
                addLink(borrower, psor, 2, 3, amt);
            }
        }
    });

    // Increase slice to 45 for maximum clarity
    const allLinks = Array.from(linksMap.values()).sort((a,b) => b.value - a.value).slice(0, 45);
    const activeNodesSet = new Set();
    allLinks.forEach(l => { activeNodesSet.add(l.source); activeNodesSet.add(l.target); });
    
    // Calculate node values for better sorting
    const nodeValues = {};
    allLinks.forEach(l => {
        nodeValues[l.source] = (nodeValues[l.source] || 0) + l.value;
        nodeValues[l.target] = (nodeValues[l.target] || 0) + l.value;
    });

    const allNodes = Array.from(nodesMap.values()).filter(n => activeNodesSet.has(n.name));

    // Multi-Pass Barycenter (Gravity) Sorting to minimize crossings
    let nodeOrder = {
        0: allNodes.filter(n => n.depth === 0).sort((a, b) => {
            // Initial bias: move small/specific entities like Banco Monex to the bottom
            if (a.name.includes("Banco Monex")) return 1;
            if (b.name.includes("Banco Monex")) return -1;
            return (nodeValues[b.name] || 0) - (nodeValues[a.name] || 0);
        }).map(n => n.name),
        1: allNodes.filter(n => n.depth === 1).map(n => n.name),
        2: allNodes.filter(n => n.depth === 2).map(n => n.name),
        3: allNodes.filter(n => n.depth === 3).map(n => n.name)
    };

    for (let iter = 0; iter < 4; iter++) {
        // Forward Pass: 1 -> 2 -> 3
        for (let d = 1; d <= 3; d++) {
            const currentLevelNodes = allNodes.filter(n => n.depth === d);
            const prevLevelOrder = nodeOrder[d - 1];
            currentLevelNodes.sort((a, b) => {
                const getAvgPos = (nodeName) => {
                    const links = allLinks.filter(l => l.target === nodeName);
                    if (links.length === 0) return 999;
                    let sumPos = 0, sumVal = 0;
                    links.forEach(l => {
                        const pos = prevLevelOrder.indexOf(l.source);
                        if (pos !== -1) { sumPos += pos * l.value; sumVal += l.value; }
                    });
                    return sumVal > 0 ? sumPos / sumVal : 999;
                };
                return getAvgPos(a.name) - getAvgPos(b.name) || (nodeValues[b.name] - nodeValues[a.name]);
            });
            nodeOrder[d] = currentLevelNodes.map(n => n.name);
        }
        // Backward Pass: 2 -> 1 -> 0
        for (let d = 2; d >= 0; d--) {
            const currentLevelNodes = allNodes.filter(n => n.depth === d);
            const nextLevelOrder = nodeOrder[d + 1];
            currentLevelNodes.sort((a, b) => {
                const getAvgPos = (nodeName) => {
                    const links = allLinks.filter(l => l.source === nodeName);
                    if (links.length === 0) return 999;
                    let sumPos = 0, sumVal = 0;
                    links.forEach(l => {
                        const pos = nextLevelOrder.indexOf(l.target);
                        if (pos !== -1) { sumPos += pos * l.value; sumVal += l.value; }
                    });
                    return sumVal > 0 ? sumPos / sumVal : 999;
                };
                return getAvgPos(a.name) - getAvgPos(b.name) || (nodeValues[b.name] - nodeValues[a.name]);
            });
            nodeOrder[d] = currentLevelNodes.map(n => n.name);
        }
    }

    const sortedNodes = [...nodeOrder[0], ...nodeOrder[1], ...nodeOrder[2], ...nodeOrder[3]]
        .map(name => nodesMap.get(name));

    const maxNodesInColumn = Math.max(
        allNodes.filter(n => n.depth === 0).length,
        allNodes.filter(n => n.depth === 1).length,
        allNodes.filter(n => n.depth === 2).length,
        allNodes.filter(n => n.depth === 3).length
    );

    const depthColors = {
        0: '#fb923c', // Lender - orange
        1: '#38bdf8', // Exporter - blue
        2: '#4ade80', // Borrower - green
        3: '#c084fc'  // Guarantor - purple
    };

    const roleLabels = {
        0: '发贷方',
        1: '出口方',
        2: '借款方',
        3: '还款担保方'
    };

    sortedNodes.forEach(n => {
        n.itemStyle = { color: depthColors[n.depth] || '#94a3b8' };
    });

    const dynamicHeight = Math.max(1200, maxNodesInColumn * 95); 
    chartDom.style.height = dynamicHeight + 'px';
    
    // CRITICAL: Must resize immediately after changing DOM height to avoid overlap
    myChart.resize();

    const option = {
        backgroundColor: 'transparent',
        tooltip: {
            trigger: 'item',
            triggerOn: 'mousemove',
            formatter: (params) => {
                if (params.dataType === 'node') {
                     const nodeData = nodesMap.get(params.name);
                     const role = roleLabels[nodeData.depth] || '实体';
                     return `<div style="padding:4px 8px;">
                                <b style="color:${params.color}">${nodeData.displayName}</b><br/>
                                <span style="font-size:0.85em; color:#94a3b8;">角色: ${role}</span><br/>
                                总流通额: $${(params.value/1e6).toFixed(2)} M
                             </div>`;
                } else {
                     return `<div style="padding:4px 8px;">
                                ${params.data.source.replace(/\u200B/g, '')} ➔ ${params.data.target.replace(/\u200B/g, '')}<br/>
                                资金流向额: $${(params.value/1e6).toFixed(2)} M
                             </div>`;
                }
            }
        },
        series: [
            {
                type: 'sankey',
                layoutIterations: 200, 
                emphasis: { focus: 'adjacency' },
                nodeAlign: 'right', 
                nodeWidth: 24,
                nodeGap: 50, 
                left: '2%',
                right: '25%', // Significant margin for right-aligned labels on the edge
                top: 50,
                bottom: 50,
                data: sortedNodes,
                links: allLinks,
                lineStyle: {
                    color: 'source',
                    curveness: 0.5,
                    opacity: 0.4
                },
                itemStyle: {
                    borderWidth: 1,
                    borderColor: '#1e293b'
                },
                label: {
                    color: '#f8fafc',
                    fontSize: 13,
                    distance: 12,
                    formatter: (params) => {
                        const nodeData = nodesMap.get(params.name);
                        const str = nodeData.displayName;
                        // Precision wrap limit: Only wrap the rightmost column (depth 3) if it hits the screen edge (~45 chars)
                        // Middle columns have plenty of space, so we allow up to 100 chars to keep them on one line.
                        const maxLength = nodeData.depth === 3 ? 45 : 100; 
                        let result = '';
                        for (let i = 0; i < str.length; i += maxLength) {
                            result += str.substring(i, i + maxLength) + (i + maxLength < str.length ? '\n' : '');
                        }
                        return result;
                    }
                },
                // All labels consistently aligned to the right (in the gap or margin)
                data: sortedNodes.map(node => ({
                    ...node,
                    label: {
                        position: 'right'
                    }
                }))
            }
        ]
    };

    myChart.setOption(option);
}

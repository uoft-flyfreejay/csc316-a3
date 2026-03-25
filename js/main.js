// js/main.js
// Map your drink types to standard emojis
const drinkEmojis = {
    "Water": "💧",
    "Coffee": "☕",
    "Arizona Green Tea": "🔋", 
    "Honey Mandarin Tea": "🍯", 
    "Milk": "🥛", 
    "Berry Smoothie": "🥤",
    "Plum juice": "🧃"
};
const defaultEmoji = "🍹"; // Fallback for anything else


const container = document.getElementById("chart-area");
const containerWidth = container.clientWidth || 800;
const containerHeight = 500;

const margin = { top: 40, right: 40, bottom: 60, left: 60 };
const width = containerWidth - margin.left - margin.right;
const height = containerHeight - margin.top - margin.bottom;

const svg = d3.select("#chart-area")
    .append("svg")
    .attr("width", width + margin.left + margin.right)
    .attr("height", height + margin.top + margin.bottom)
    .append("g")
    .attr("transform", `translate(${margin.left},${margin.top})`);

const tooltip = d3.select("#tooltip");

// Custom date parser to handle inconsistent formats, extra spaces, seconds, and AM/PM
function parseDateString(dateStr) {
    if (!dateStr) return null;
    
    // Normalize spaces (turns double spaces into a single space)
    dateStr = dateStr.replace(/\s+/g, ' ').trim();
    let parts = dateStr.split(' ');
    
    // Extract DD/MM/YYYY
    let dateParts = parts[0].split('/');
    if (dateParts.length !== 3) return null;
    
    let day = parseInt(dateParts[0], 10);
    let month = parseInt(dateParts[1], 10) - 1; // JS months are 0-indexed
    let year = parseInt(dateParts[2], 10);
    
    let hours = 12; // Default to noon if no time is provided at all
    let minutes = 0;
    
    // Extract Time if it exists
    if (parts.length > 1) {
        let timeParts = parts[1].split(':');
        hours = parseInt(timeParts[0], 10);
        minutes = parseInt(timeParts[1], 10);
        
        // Check for AM/PM indicators anywhere in the string
        let isPM = dateStr.toUpperCase().includes('PM');
        let isAM = dateStr.toUpperCase().includes('AM');
        
        // Correct the hours based on AM/PM (ignoring 24h formats that already exceed 12)
        if (isPM && hours < 12) {
            hours += 12;
        }
        if (isAM && hours === 12) {
            hours = 0; // Midnight edge case
        }
    }
    
    const parsed = new Date(year, month, day, hours, minutes);
    
    // Return null if the result is somehow still an Invalid Date
    return isNaN(parsed.getTime()) ? null : parsed;
}

let globalData = [];
let currentXMode = "timeline"; // Keep track of the current axis state

const xScale = d3.scaleTime().range([0, width]);
const yScale = d3.scaleLinear().range([height, 0]);
const rScale = d3.scaleSqrt().range([4, 15]); 
const colorScale = d3.scaleOrdinal(d3.schemeCategory10);

const xAxisGroup = svg.append("g")
    .attr("class", "x-axis")
    .attr("transform", `translate(0,${height})`);

const yAxisGroup = svg.append("g")
    .attr("class", "y-axis");

// Axes labels
const xAxisLabel = svg.append("text")
    .attr("class", "x-axis-label")
    .attr("x", width / 2)
    .attr("y", height + 45)
    .attr("text-anchor", "middle")
    .text("Timeline");

svg.append("text")
    .attr("class", "y-axis-label")
    .attr("x", -(height / 2))
    .attr("y", -45)
    .attr("transform", "rotate(-90)")
    .attr("text-anchor", "middle")
    .text("Amount (ml)");

const brush = d3.brushX()
    .extent([[0, 0], [width, height]])
    .on("brush end", brushed);

svg.append("g")
    .attr("class", "brush")
    .call(brush);

const circlesGroup = svg.append("g").attr("class", "circles-group");

// Load the data
d3.csv("data/drinking_data.csv").then(data => {
    
    // Add 'index' to the arguments here
    data.forEach((d, index) => {
        d.id = index; 
        
        d.date = parseDateString(d['Timestamp (YYYY-MM-DD HH:MM)']);
        d.amount = +d['Amount (ml)'] || 0;
        d.drinkType = d['Type of Drink'];
        d.mood = d['Mood'];
        d.context = d['Activity before drinking'];
        
        if (d.date) {
            d.timeOfDay = new Date(1970, 0, 1, d.date.getHours(), d.date.getMinutes());
        }
    });

    globalData = data.filter(d => d.date && d.amount > 0);

    // Populate dropdowns
    const drinkTypes = Array.from(new Set(globalData.map(d => d.drinkType))).sort();
    const moods = Array.from(new Set(globalData.map(d => d.mood))).sort();

    const drinkSelect = d3.select("#drink-filter");
    drinkTypes.forEach(type => {
        // Look up the emoji from the dictionary we made earlier
        const emoji = drinkEmojis[type] || defaultEmoji; 
        
        drinkSelect.append("option")
            .text(`${type} ${emoji}`) 
            .attr("value", type);     
    });

    const moodSelect = d3.select("#mood-filter");
    moods.forEach(mood => {
        moodSelect.append("option").text(mood).attr("value", mood);
    });

    // Event listeners
    d3.select("#drink-filter").on("change", updateChart);
    d3.select("#mood-filter").on("change", updateChart);
    d3.selectAll("input[name='xaxis-mode']").on("change", function() {
        currentXMode = this.value;
        updateChart();
    });

    updateChart();
});

function updateChart() {
    const selectedDrink = d3.select("#drink-filter").property("value");
    const selectedMood = d3.select("#mood-filter").property("value");

    let filteredData = globalData.filter(d => {
        const matchDrink = selectedDrink === "all" || d.drinkType === selectedDrink;
        const matchMood = selectedMood === "all" || d.mood === selectedMood;
        return matchDrink && matchMood;
    });

    yScale.domain([0, d3.max(filteredData, d => d.amount) * 1.2]); 
    rScale.domain(d3.extent(globalData, d => d.amount));
    
    let xAxisCall;

    // Handle X Axis Swap
    if (currentXMode === "timeline") {
        xScale.domain(d3.extent(filteredData, d => d.date)).nice();
        xAxisCall = d3.axisBottom(xScale).ticks(6);
        xAxisLabel.text("Timeline");
    } else {
        // Force domain from 00:00 to 23:59 on the dummy day
        xScale.domain([new Date(1970, 0, 1, 0, 0), new Date(1970, 0, 1, 23, 59)]);
        // Format to only show hours and minutes
        xAxisCall = d3.axisBottom(xScale)
            .ticks(d3.timeHour.every(2))
            .tickFormat(d3.timeFormat("%H:%M"));
        xAxisLabel.text("Time of Day (24-Hour)");
    }
    
    xAxisGroup.transition().duration(800).call(xAxisCall);
    yAxisGroup.transition().duration(800).call(d3.axisLeft(yScale));

    // Data Join for bubbles
    const circles = circlesGroup.selectAll("circle")
        .data(filteredData, d => d.id); // <--- CHANGED: Use the unique ID here

    // ==========================================
    // BUBBLE ANIMATIONS (POUR & DRAIN)
    // ==========================================

    // Use "text" elements with a specific class
    const nodes = circlesGroup.selectAll("text.drink-emoji")
        .data(filteredData, d => d.id); 

    // 1. Exit old elements: "Drain" them out the bottom
    nodes.exit()
        .transition().duration(500)
        .attr("y", height + 50) 
        .attr("opacity", 0)
        .remove();

    // 2. Enter new elements: Start them off-screen at the top
    const enterNodes = nodes.enter()
        .append("text")
        .attr("class", "drink-emoji")
        .text(d => drinkEmojis[d.drinkType] || defaultEmoji)
        // Center the emoji directly on the coordinate
        .attr("text-anchor", "middle")
        .attr("dominant-baseline", "central")
        // Use the radius scale to drive the font size!
        .attr("font-size", d => `${rScale(d.amount) * 2}px`)
        .attr("x", d => currentXMode === "timeline" ? xScale(d.date) : xScale(d.timeOfDay))
        .attr("y", -50) // Start above the canvas
        .attr("opacity", 0.9)
        .style("cursor", "pointer")
        .style("user-select", "none") // Prevents accidental text highlighting
        .style("pointer-events", "all")
        // Tooltips
        .on("mouseover", (event, d) => {
            // Scale up slightly on hover for a nice effect
            d3.select(event.currentTarget)
              .attr("font-size", `${rScale(d.amount) * 2.5}px`)
              .attr("opacity", 1);
              
            tooltip.style("opacity", 1)
                .html(`
                    <strong>${d.drinkType}</strong><br/>
                    <small>${d.date.toLocaleString()}</small><br/>
                    Amount: ${d.amount} ml<br/>
                    Mood: ${d.mood}<br/>
                    Activity: ${d.context}
                `);
        })
        .on("mousemove", (event) => {
            tooltip.style("left", (event.pageX + 15) + "px")
                   .style("top", (event.pageY - 20) + "px");
        })
        .on("mouseout", (event, d) => {
            // Return to normal size
            d3.select(event.currentTarget)
              .attr("font-size", `${rScale(d.amount) * 2}px`)
              .attr("opacity", 0.9);
            tooltip.style("opacity", 0);
        });

    // 3. Animate new emojis dropping in
    enterNodes.transition()
        .duration(1000)
        .ease(d3.easeBounceOut)
        .attr("y", d => yScale(d.amount));

    // 4. Animate existing emojis shifting smoothly
    nodes.transition()
        .duration(800)
        .attr("x", d => currentXMode === "timeline" ? xScale(d.date) : xScale(d.timeOfDay))
        .attr("y", d => yScale(d.amount))
        .attr("font-size", d => `${rScale(d.amount) * 2}px`);


    // Determine what category to group by based on the filter
    // If "All Drinks" is selected, show Top Drinks. Otherwise, show Top Moods.
    // ==========================================
    // UPDATE TOP 5 DRINKS TABLE
    // ==========================================
    // Count occurrences of each drink type
    const drinkCounts = d3.rollup(filteredData, v => v.length, d => d.drinkType);
    
    const top5Drinks = Array.from(drinkCounts, ([key, value]) => ({ key, value }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 5);

    const drinksTbody = d3.select("#top5-drinks-body");
    const drinkRows = drinksTbody.selectAll("tr")
        .data(top5Drinks, d => d.key); 

    drinkRows.exit().remove();

    const enterDrinkRows = drinkRows.enter().append("tr");
    enterDrinkRows.append("td").attr("class", "row-name").style("font-weight", "500");
    enterDrinkRows.append("td").attr("class", "row-count").style("color", "#666");

    const mergedDrinkRows = enterDrinkRows.merge(drinkRows);
    mergedDrinkRows.order();
    mergedDrinkRows.select(".row-name").text(d => d.key);
    mergedDrinkRows.select(".row-count").text(d => d.value);

    // ==========================================
    // UPDATE TOP 5 MOODS TABLE
    // ==========================================
    // Count occurrences of each mood
    const moodCounts = d3.rollup(filteredData, v => v.length, d => d.mood);
    
    const top5Moods = Array.from(moodCounts, ([key, value]) => ({ key, value }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 5);

    const moodsTbody = d3.select("#top5-moods-body");
    const moodRows = moodsTbody.selectAll("tr")
        .data(top5Moods, d => d.key); 

    moodRows.exit().remove();

    const enterMoodRows = moodRows.enter().append("tr");
    enterMoodRows.append("td").attr("class", "row-name").style("font-weight", "500");
    enterMoodRows.append("td").attr("class", "row-count").style("color", "#666");

    const mergedMoodRows = enterMoodRows.merge(moodRows);
    mergedMoodRows.order(); 
    mergedMoodRows.select(".row-name").text(d => d.key);
    mergedMoodRows.select(".row-count").text(d => d.value);
} // <-- Closing bracket for updateChart()


function brushed(event) {
    const selection = event.selection;
    
    if (!selection) {
        d3.select("#brush-volume").text("0 ml");
        d3.select("#brush-details").text("No time range selected.");
        // Target the text elements to reset opacity
        circlesGroup.selectAll("text.drink-emoji").attr("opacity", 0.9);
        return;
    }

    const [x0, x1] = selection;
    const dateRange = [xScale.invert(x0), xScale.invert(x1)];

    let totalVolume = 0;
    
    // Target the text elements for highlighting
    circlesGroup.selectAll("text.drink-emoji")
        .attr("opacity", d => {
            const targetDate = currentXMode === "timeline" ? d.date : d.timeOfDay;
            const isSelected = targetDate >= dateRange[0] && targetDate <= dateRange[1];
            if (isSelected) totalVolume += d.amount;
            return isSelected ? 1 : 0.2; // 1 for fully visible, 0.2 for faded
        });


    d3.select("#brush-volume").text(`${totalVolume} ml`);
    
    // Format the sub-text dynamically depending on the active axis
    if (currentXMode === "timeline") {
        const timeFormat = d3.timeFormat("%b %d, %H:%M");
        d3.select("#brush-details").text(`From ${timeFormat(dateRange[0])} to ${timeFormat(dateRange[1])}`);
    } else {
        const timeFormat = d3.timeFormat("%H:%M");
        d3.select("#brush-details").text(`Between ${timeFormat(dateRange[0])} and ${timeFormat(dateRange[1])}`);
    }
}
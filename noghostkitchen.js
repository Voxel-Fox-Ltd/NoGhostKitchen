const GHOST_STYLE = "filter: opacity(0.3);";  // Style to apply to ghost kitchens
var hideGhostKitchens = false;  // whether or not to hide them completely


const TRUSTED_CHAINS = [
    "ASDA",
    "Beefeater",
    "Burger King",
    "Caffè Nero",
    "Co-Operative",
    "Coop",
    "Costa Coffee",
    "Domino's",
    "Five Guys",
    "Greggs",
    "Harvester",
    "Iceland",
    "KFC",
    "McDonald's",
    "Miller & Carter",
    "Morrisons",
    "Nando's",
    "Papa John's",
    "Pizza Hut",
    "PizzaExpress",
    "Pret A Manger",
    "Sainsbury's",
    "Starbucks",
    "Subway",
    "Taco Bell",
    "Tesco",
    "Toby Carvery",
    "Wagamama",
    "Wendy's",
]  // known and "trusted" chains


var allGhostKitchens = {};  // str: list[str] (of kitchen names)
var currentSearch = null;


function generateRandomString() {
    return Math.floor(Math.random() * Date.now()).toString(36);
};


function hasNumber(str) {
    return /\d/.test(str);
}


function escapeHTML(str) {
    return new Option(str).innerHTML;
}


function getCardParent(element) {
    let x = element.parentNode;
    if(x.dataset.qa == "restaurant-availability") {
        return x.parentNode;
    }
    return x;
}


function normaliseRestaurantAddress(restaurant) {
    /**
     * Simplify a restaurant address into some kind of normalised form.
     * This might not be perfect, but yknow. I do my best.
     * */

    const postcode = restaurant.Address.Postcode;
    const city = restaurant.Address.City;

    // Normalise a little
    let add = restaurant
        .Address
        .FirstLine
        .trim()
        .toLowerCase()
        .replace("\r", "\n")
        .replace("\n\n", "\n")
    ;

    // Work out our lines and commas
    // If the first line is `Unit X`, combine with the second line
    // If there's a comma we take the first part, UNLESS it doesn't contain a number, in which
    // case we take the second part
    if(add.includes("\n")) {
        let lines = add.split("\n").map(l => l.trim()).filter(l => l.length > 0);

        // Remove city and postcode from last line, and or entire last line if it's just one of those things
        let lastLine = lines[lines.length - 1];
        let regex = new RegExp(`\\b${city.toLowerCase()}\\b|\\b${postcode.toLowerCase()}\\b|\\b${postcode.toLowerCase().replace(" ", "")}\\b`, 'g');
        lastLine = lastLine.replace(regex, "").trim();
        if(lastLine.length == 0) { lines.pop(); }
        else { lines[lines.length - 1] = lastLine; }

        // Do everything else
        if(lines.length > 1 && /^unit \d+\w?$/.test(lines[0])) {
            add = (lines[0] + " " + lines[1]).trim();
        }
        else if(hasNumber(lines[0])) {
            add = lines[0];
        }
        else if(hasNumber(lines[1])) {
            add = lines[1];
        }
        else {
            add = lines[0];
        }
    }
    if(add.includes(",")) {
        let parts = add.split(",").map(p => p.trim()).filter(p => p.length > 0);
        if(parts[parts.length - 1] == restaurant.Address.City.toLowerCase()) { parts.pop(); }
        if(parts.length > 1 && /^unit \d+\w?$/.test(parts[0])) {
            parts = [(parts[0] + " " + parts[1]).trim(), ...parts.slice(2)];
        }
        if(parts.length > 1) {
            if(hasNumber(parts[0]) && parts[0].length > 3) {
                add = parts[0];
            }
            else if(hasNumber(parts[0])) {
                add = parts[0] + " " + parts[1];
            }
            else {
                add = parts[1];
            }
        }
        else {
            add = parts[0];
        }
    }

    // Convert abbreviations (st -> street or saint, rd -> road), remove commas and apostrophes,
    // extra spaces
    add = add
        .trim()
        .replace("\n", " ")
        .replace("\r", "")
        .replace(",", " ")
        .replace(/(\d) (st\.?) /g, "$1 saint ")
        .replace(/ (st\.?)$/g, " street")
        .replace(/ rd\.?$/, " road")
        .replace("'", "")
        .trim();
    while(add.includes("  ")) { add = add.replace("  ", " "); }

    // Remove postcode from address line
    if(add.endsWith(postcode.toLowerCase())) {
        add = add.replace(postcode.toLowerCase(), "").trim();
    }
    else if(add.endsWith(postcode.toLowerCase().replace(" ", ""))) {
        add = add.replace(postcode.toLowerCase().replace(" ", ""), "").trim();
    }
    while(add.includes("  ")) { add = add.replace("  ", " "); }

    // Remove city from address line
    if(add.includes(city.toLowerCase())) {
        add = add.replace(city.toLowerCase(), "").trim();
    }
    while(add.includes("  ")) { add = add.replace("  ", " "); }

    // Special cases that we can let be unique regardless of sharing an address
    if(add.endsWith("retail park")) { return add + " " + generateRandomString(); }

    // And done
    return add;
}


async function main() {
    /**
     * Run when the extension is loaded, which will only happen on just-eat.co.uk/area/* pages.
     * */

    console.log("NoGhostKitchen extension reloaded");

    // Get the area from the current URL
    const areaWhole = window.location.pathname.split("/")[2];  // co3-colchester
    const area = areaWhole.split("-")[0];  // co3
    allGhostKitchens = {};
    currentSearch = areaWhole;

    // Get data from JE API
    const site = await fetch(`https://uk.api.just-eat.io/restaurants/bypostcode/${area}`);
    const data = await site.json();
    console.log("NoGhostKitchen data loaded:", data);

    // Loop through all the restaurants, keep a list of the ones where their address is used
    // multiple times
    const addressKitchens = {};  // { "address": [list of kitchens] }
    data.Restaurants.forEach(restaurant => {
        if(TRUSTED_CHAINS.map(name => restaurant.Name.toLowerCase().includes(name.toLowerCase())).some(v => v)) {
            if ("_CHAIN" in addressKitchens) {
                addressKitchens["_CHAIN"].push(restaurant);
            } else {
                addressKitchens["_CHAIN"] = [restaurant];
            }
            return;  // Skip chains
        }
        const address = normaliseRestaurantAddress(restaurant)
        restaurant.SimpleAddress = address;  // Store the simplified address for later use
        if (address in addressKitchens) {
            addressKitchens[address].push(restaurant);
        } else {
            addressKitchens[address] = [restaurant];
        }
    });

    // Let's flatten that into a list of kitchens we hate
    const ghostKitchens = [];
    Object.entries(addressKitchens).forEach(([address, kitchenList]) => {
        if(address == "_CHAIN") return;  // Skip chains
        if (kitchenList.length > 1) {
            ghostKitchens.push(...kitchenList);
            kitchenList.forEach(gk => {
                allGhostKitchens[gk.UniqueName] = kitchenList.map(k => k.Name).filter(n => n != gk.Name);
            });
        }
    });
}


function addNewKitchenNames() {
    /**
     * Add the restaurant name to the restaurant card so we can see what other names they operate
     * under.
     * */

    const kitchens = document.querySelectorAll(`div[data-qa="restaurant-card"]:not([data-noghostkitchen])`);
    kitchens.forEach(kitchen => {
        kitchen.dataset.noghostkitchen = "";  // Mark as done

        const link = kitchen.querySelector('a[data-qa^="restaurant-card-"]');
        if(!link) {
            console.log("No link found for kitchen:", kitchen);
            return;
        }

        const uniqueName = link.dataset.qa.replace("restaurant-card-", "");
        if(!(uniqueName in allGhostKitchens)) {
            return;
        }

        const otherNames = allGhostKitchens[uniqueName];
        if(otherNames.length == 0) {
            return;
        }

        const nameDiv = kitchen.querySelector('div[data-qa="restaurant-info-name"]');
        if(!nameDiv) {
            console.log("No name div found for kitchen:", kitchen);
            return;
        }

        getCardParent(kitchen).classList.add("noghostkitchen-detected");
        const otherNamesDiv = document.createElement("div");
        otherNamesDiv.classList = ["noghostkitchen-other-names"];
        otherNamesDiv.style.fontSize = "0.8em";
        otherNamesDiv.style.color = "#900";
        otherNamesDiv.style.marginTop = "0.2em";
        otherNamesDiv.innerText = `Also known as:`
        const otherNamesList = document.createElement("ul");
        otherNamesList.style.marginTop = "0";
        otherNames.forEach(n => {
            const li = document.createElement("li");
            li.innerText = n;
            otherNamesList.appendChild(li);
        });
        otherNamesDiv.appendChild(otherNamesList);
        nameDiv.appendChild(otherNamesDiv);
        console.log("Created new name div for kitchen:", uniqueName, otherNames, nameDiv);
    });
}


async function loop() {
    /**
     * Run every second to see if new restaurants have loaded.
     * */

    let res = await browser.storage.sync.get("hide");
    if(res.hide) {
        hideGhostKitchens = true;
    }
    else {
        hideGhostKitchens = false;
    }
    if(document.querySelector("#noghostkitchen-style").dataset.hidden != (hideGhostKitchens ? "true" : "false")) {
        document.querySelectorAll("#noghostkitchen-style").forEach(e => e.remove());
        loadSettings();
    }
    if(window.location.pathname.split("/")[2] != currentSearch) {
        console.log("NoGhostKitchen detected URL change, reloading data");
        main();
        loop();
        return;
    }
    addNewKitchenNames();
    setTimeout(loop, 1_000);
}


async function loadSettings() {
    try {
        let res = await browser.storage.sync.get("hide");
        if(res.hide) {
            hideGhostKitchens = true;
        }
        else {
            hideGhostKitchens = false;
        }
        console.log("Loaded settings - hideGhostKitchens:", hideGhostKitchens);
    } catch(e) {
        console.error("NoGhostKitchen: Unable to get options from storage, using defaults:", e);
    }

    // Add CSS style
    const style = document.createElement("style");
    style.id = "noghostkitchen-style";
    style.innerText = `
        .noghostkitchen-detected{ ${hideGhostKitchens ? "display: none;" : GHOST_STYLE} }
    `;
    style.dataset.hidden = hideGhostKitchens ? "true" : "false";
    document.head.appendChild(style);
}


loadSettings().then(() => {
    main().then(() => {
        console.log("NoGhostKitchen extension finished");
        console.log("Starting loop to monitor for new kitchens loaded on page");
        loop();
    })
});

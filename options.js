async function saveOptions(e) {
    e.preventDefault();
    await browser.storage.sync.set({
        hide: document.querySelector("#hide-enable").checked
    });
    // document.querySelector("#log").value = `${new Date()} - Saved\n` + document.querySelector("#log").value;
}

async function restoreOptions() {
    let res = await browser.storage.sync.get("hide");
    if(res.hide) {
        document.querySelector("#hide-enable").checked = true;
    }
    else {
        document.querySelector("#hide-disable").checked = true;
    }
}

document.addEventListener("DOMContentLoaded", restoreOptions);
document.querySelector("form").addEventListener("submit", saveOptions);

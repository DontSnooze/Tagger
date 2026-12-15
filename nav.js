// navigation

/* Set the width of the side navigation to 250px */
function openNav() {
  document.getElementById("leftNav").style.width = "275px";
}

/* Set the width of the side navigation to 0 */
function closeNav() {
  document.getElementById("leftNav").style.width = "0";
}

function toggleNavSettings() {

    const settings = document.getElementById("nav-settings");
    const button = document.getElementById("toggle-settings-button");

    if (settings.classList.contains("settings-hidden")) {
        settings.classList.remove("settings-hidden");
        button.textContent = "Hide More";
    } else {
        settings.classList.add("settings-hidden");
        button.textContent = "More Settings";
    }
}

/* Set the width of the comments navigation to 250px */
function openCommentsNav() {
  document.getElementById("commentsNav").style.width = "250px";
}

/* Set the width of the comments navigation to 0 */
function closeCommentsNav() {
  document.getElementById("commentsNav").style.width = "0";
}
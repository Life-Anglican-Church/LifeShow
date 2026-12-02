window.addEventListener("lifeshow-response", event => window.receiveLifeShow?.(...JSON.parse(event.detail)));
window.addEventListener("lifeshow-stage", event => window.receiveStagePreview?.(...JSON.parse(event.detail)));
window.addEventListener("lifeshow-pause", () => window.pauseLifeShow?.());

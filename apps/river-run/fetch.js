(async function () {
    if (!window.__civRiverRunLastReport) {
        await log("No retained River Run report in this game process.");
        return;
    }
    await sendCivInputProReport(window.__civRiverRunLastReport);
})();




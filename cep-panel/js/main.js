(function () {
  "use strict";

  var BRIDGE_URL = "http://127.0.0.1:48731";
  var POLL_MS = 1000;
  var cs = new CSInterface();
  var busy = false;
  var loaded = false;
  var dom = {};

  function bindDom() {
    dom.statusPill = document.getElementById("status-pill");
    dom.bridgeStatus = document.getElementById("bridge-status");
    dom.queuedCount = document.getElementById("queued-count");
    dom.lastJob = document.getElementById("last-job");
    dom.log = document.getElementById("log");
    document.getElementById("probe-button").addEventListener("click", probePremiere);
    document.getElementById("marker-button").addEventListener("click", createTestMarker);
  }

  function log(message) {
    var stamp = new Date().toLocaleTimeString();
    dom.log.textContent = "[" + stamp + "] " + message + "\n" + dom.log.textContent;
  }

  function setOnline(isOnline, message) {
    dom.statusPill.textContent = isOnline ? "Online" : "Offline";
    dom.statusPill.className = "pill " + (isOnline ? "online" : "offline");
    dom.bridgeStatus.textContent = message || (isOnline ? "Connected" : "Waiting");
  }

  function loadExtendScript() {
    var extensionPath = cs.getSystemPath(SystemPath.EXTENSION);
    var jsxPath = extensionPath + "/jsx/premiereAutomation.jsx";
    cs.evalScript("$.evalFile('" + jsxPath.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "')", function () {
      loaded = true;
      log("ExtendScript loaded.");
    });
  }

  function request(method, path, body, callback) {
    var xhr = new XMLHttpRequest();
    xhr.open(method, BRIDGE_URL + path, true);
    xhr.setRequestHeader("Content-Type", "application/json");
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4) return;
      if (xhr.status >= 200 && xhr.status < 300) {
        callback(null, xhr.responseText ? JSON.parse(xhr.responseText) : null);
      } else if (xhr.status === 204) {
        callback(null, null);
      } else {
        callback(new Error("Bridge request failed: " + xhr.status + " " + xhr.responseText));
      }
    };
    xhr.send(body ? JSON.stringify(body) : null);
  }

  function executeJob(job) {
    if (!loaded) {
      request("POST", "/jobs/" + job.id + "/fail", { error: "ExtendScript runtime not loaded yet." }, function () {});
      busy = false;
      return;
    }
    var payload = JSON.stringify(job).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    cs.evalScript("PremiereAutomation.dispatch('" + payload + "')", function (rawResult) {
      var result;
      try {
        result = JSON.parse(rawResult || "{}");
      } catch (error) {
        request("POST", "/jobs/" + job.id + "/fail", { error: "Invalid ExtendScript result: " + rawResult }, function () {});
        busy = false;
        return;
      }

      if (result.ok) {
        request("POST", "/jobs/" + job.id + "/complete", result, function () {
          dom.lastJob.textContent = job.tool;
          log("Completed " + job.tool + " (" + job.id + ").");
          busy = false;
        });
      } else {
        request("POST", "/jobs/" + job.id + "/fail", { error: result.error || "Premiere job failed", result: result }, function () {
          dom.lastJob.textContent = job.tool + " failed";
          log("Failed " + job.tool + ": " + (result.error || "unknown error"));
          busy = false;
        });
      }
    });
  }

  function poll() {
    if (busy) return;
    busy = true;
    request("GET", "/health", null, function (healthError, health) {
      if (healthError) {
        setOnline(false, "Bridge offline");
        busy = false;
        return;
      }
      setOnline(true, "Connected");
      dom.queuedCount.textContent = String(health.queued || 0);
      leaseJob();
    });
  }

  function leaseJob() {
    request("GET", "/jobs/next", null, function (error, job) {
      if (error || !job) {
        busy = false;
        return;
      }
      executeJob(job);
    });
  }

  function probePremiere() {
    cs.evalScript("PremiereAutomation.dispatch('" + JSON.stringify({ id: "panel-probe", tool: "probe", args: {} }).replace(/'/g, "\\'") + "')", function (raw) {
      log("Probe: " + raw);
    });
  }

  function createTestMarker() {
    request("POST", "/jobs", {
      tool: "create_review_marker",
      args: {
        sequence: { duplicateBeforeEdit: false },
        timeSeconds: 0,
        message: "Premiere MCP Automation test marker",
        durationSeconds: 0.5,
        color: 2
      }
    }, function (error, job) {
      if (error) {
        log("Could not enqueue marker: " + error.message);
        return;
      }
      log("Queued marker job " + job.id + ".");
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    bindDom();
    loadExtendScript();
    poll();
    setInterval(poll, POLL_MS);
  });
})();

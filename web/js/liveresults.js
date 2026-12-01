var LiveResults;
(function (LiveResults) {
  // ReSharper disable once InconsistentNaming
  LiveResults.Instance = null;
  var AjaxViewer = /** @class */ (function () {
    function AjaxViewer(local, competitionId, language, classesDiv, lastPassingsDiv, resultsHeaderDiv, resultsDiv, txtResetSorting,
      resources, isMultiDayEvent, isSingleClass, setAutomaticUpdateText, setCompactViewText, runnerStatus, showTenthOfSecond, radioPassingsDiv,
      EmmaServer, Time4oServer, filterDiv = null, fixedTable = false) {
      var _this = this;
      this.local = local;
      this.competitionId = competitionId;
      this.LiveResID = null;
      this.LiveloxID = 0;
      this.language = language;
      this.classesDiv = classesDiv;
      this.lastPassingsDiv = lastPassingsDiv;
      this.resultsHeaderDiv = resultsHeaderDiv;
      this.resultsDiv = resultsDiv;
      this.radioPassingsDiv = radioPassingsDiv;
      this.txtResetSorting = txtResetSorting;
      this.resources = resources;
      this.isMultiDayEvent = isMultiDayEvent;
      this.isSingleClass = isSingleClass;
      this.setAutomaticUpdateText = setAutomaticUpdateText;
      this.setCompactViewText = setCompactViewText;
      this.runnerStatus = runnerStatus;
      this.EmmaServer = EmmaServer;
      this.Time4oServer = Time4oServer;
      this.fixedTable = fixedTable;
      this.updateAutomatically = true;
      this.autoUpdateLastPassings = true;
      this.compactView = true;
      this.showEcardTimes = false;
      this.showTimesInSprint = false;
      this.showCourseResults = false;
      this.showTenthOfSecond = false;
      this.lastchanged = 0;
      this.clubUpdateInterval = 20000;
      this.classUpdateInterval = 60000;
      this.inactiveTimeout = 30 * 60;
      this.inactiveTimer = 0;
      this.radioHighTime = 15;
      this.highTime = 60;
      this.animTime = 700;
      this.animating = false;
      this.numAnimElements = 0;
      this.startBeepActive = false;
      this.audioMute = true;
      this.classUpdateTimer = null;
      this.passingsUpdateTimer = null;
      this.radioPassingsUpdateTimer = null;
      this.runnerListTimer = null;
      this.resUpdateTimeout = null;
      this.updatePredictedTimeTimer = null;
      this.updateStartRegistrationTimer = null;
      this.resultsSource = null;
      this.classListRequest = null;
      this.classListController = null;
      this.classListError = null;
      this.classListFailures = 0;
      this.classListNeedsRender = true;
      this.classListFirst = false;
      this.resultGeneration = 0;
      this.resultController = null;
      this.pendingNavigation = null;
      this.resultView = null;
      this.resultError = null;
      this.resultFailures = 0;
      this.streams = {};
      this.lastPassingsCursor = null;
      this.lastPassingsInitialized = false;
      this.radioSelection = null;
      this.radioCursor = null;
      this.resultRendered = false;
      this.resultNeedsRender = false;
      this.resultStructure = null;
      this.lastRunnerListHash = "";
      this.lastPassingsSince = "";
      this.lastPassingsSinceDbid = 0;
      this.lastPassingsUpdateEtag = "";
      this.passingsQueue = [];
      this.isAnimatingPassings = false;
      this.lastRadioPassingsUpdateHash = "";
      this.lastClassHash = "";
      this.lastClubHash = "";
      this.curClassName = null;
      this.curClubName = null;
      this.curSplitView = null;
      this.curRelayView = null;
      this.curClassNumberOfRunners = 0;
      this.curClassSplits = null;
      this.curClassSplitsBests = null;
      this.curClassSplitsStatus = null;
      this.curClassIsMassStart = false;
      this.curClassIsRelay = false;
      this.curClassIsLapTimes = false;
      this.curClassIsCourse = false;
      this.curClassNumSplits = false;
      this.curClassIsUnranked = false;
      this.curClassHasBibs = false;
      this.curClubSplits = null;
      this.curSplitData = null;
      this.highlightID = null;
      this.currentTable = null;
      this.serverTimeDiff = 0;
      this.eventTimeZoneDiff = 0;
      this.timeZone = "Europe/Oslo";
      this.radioData = null;
      this.compName = "";
      this.compDate = "";
      this.qualLimits = null;
      this.qualClasses = null;
      this.qualLim = -1;
      this.messageBibs = [];
      this.noSplits = false;
      this.filterDiv = filterDiv;
      this.prewShownId = Array(0);
      this.predData = Array(0);
      this.rankedStartlist = true;
      this.relayClasses = [];
      this.courses = {};
      this.courseNames = {};
      this.activeClasses = null;
      this.runnerList = null;
      this.speakerView = false;
      this.shortSprint = false;
      this.browserType = this.isMobile(); // 1:Mobile, 2:iPad, 3:PC and other
      this.maxNameLength = (this.browserType == 1 ? 15 : (this.browserType == 2 ? 22 : 30));
      this.maxClubLength = (this.browserType == 1 ? 12 : (this.browserType == 2 ? 15 : 20));
      this.restartTimeOffset = 100 * 3600 * 100; // 100 hours added to time for restarted runners

      if (Time4oServer) {
        this.updateInterval = 3000;
        this.radioUpdateInterval = 15000;
        this.apiURL = "https://center.time4o.com/api/v1/";
        if (this.local) {
          this.splitApiURL = "api/api.php";
          this.radioURL = "api/radioapi.php";
          this.messageURL = "api/messageapi.php";
        }
        else {
          this.splitApiURL = "//api.liveres.live/api.php";
          this.radioURL = "//api.liveres.live/radioapi.php"
          this.messageURL = "//api.liveres.live/messageapi.php";
        }
      }
      else if (EmmaServer) {
        this.updateInterval = 10000;
        this.radioUpdateInterval = 5000;
        this.apiURL = "https://api.orienteering.services/competitions/";
        // https://api.orienteering.services/competitions/37565/classresults?class=H14
        this.radioURL = "";
        this.messageURL = "";
      }
      else if (this.local) {
        this.updateInterval = 2000;
        this.radioUpdateInterval = 2000;
        this.apiURL = "api/api.php";
        this.radioURL = "api/radioapi.php";
        this.messageURL = "api/messageapi.php";
      }
      else { // LiveRes
        this.updateInterval = 5000;
        this.radioUpdateInterval = 5000;
        this.apiURL = "//api.liveres.live/api.php";
        this.radioURL = "//api.liveres.live/radioapi.php";
        this.messageURL = "//api.liveres.live/messageapi.php";
      }
      LiveResults.Instance = this;

      // Single-view pages select their explicit view during startup, so an existing hash must not override it.
      $(document).ready(function () {
        if (!_this.isSingleClass)
          _this.onload();
      });

      $(window).on('hashchange', function () {
        _this.onload();
      });
    }


    AjaxViewer.prototype.onload = function () {
      var _this = this;
      if (window.location.hash) {
        var hash = window.location.hash.substring(1);
        var cl;
        if (hash.indexOf('club::') >= 0) {
          cl = decodeURIComponent(hash.substring(6));
          if (cl != _this.curClubName) {
            _this.viewClubResults(cl);
          }
        }
        else if (hash.indexOf('splits::') >= 0 && hash.indexOf('::course::') >= 0) {
          var coind = hash.indexOf('::course::');
          cl = decodeURIComponent(hash.substring(8, coind));
          var co = hash.substring(coind + 10);
          if (_this.curSplitView == null || cl != _this.curSplitView[0] || co != _this.curSplitView[1])
            _this.viewSplitTimeResults(cl, co);
        }
        else if (hash.indexOf('relay::') >= 0) {
          cl = decodeURIComponent(hash.substring(7));
          if (cl != _this.curRelayView) {
            _this.viewRelayResults(cl);
          }
        }
        else {
          cl = decodeURIComponent(hash);
          if (cl != _this.curClassName) {
            _this.chooseClass(cl);
          }
        }
      }
    }


    AjaxViewer.prototype.startPredictedTimeTimer = function () {
      var _this = this;
      let dt = new Date();
      let ms = dt.getMilliseconds();
      let timer = (ms > 950 ? 2000 - ms : 1000 - ms);
      this.updatePredictedTimeTimer = setTimeout(function () { _this.updatePredictedTimes(); }, timer);
      return;
    };


    // Update list of runners
    AjaxViewer.prototype.updateRunnerList = function () {
      if (this.EmmaServer)
        return Promise.resolve(null);
      return this.pollStream("runners", this.classUpdateInterval, async signal => {
        await this.ensureStreamClasses(signal);
        return this.getResultsSource().getRunners({
          signal, classes: this.activeClasses, timeZone: this.timeZone, intervalMs: this.classUpdateInterval
        });
      }, (result, retryRender) => {
        if (result.changed || !this.runnerList || retryRender)
          this.runnerList = result.data;
      }, () => this.classUpdateInterval);
    };


    AjaxViewer.prototype.stopStream = function (name) {
      const state = this.streams[name];
      if (!state)
        return;
      state.generation++;
      clearTimeout(state.timer);
      state.timer = null;
      state.controller?.abort();
      state.controller = null;
      state.request = null;
    };

    AjaxViewer.prototype.ensureStreamClasses = async function (signal) {
      if (!this.Time4oServer || this.activeClasses)
        return;
      if (this.classListRequest)
        await this.classListRequest;
      signal.throwIfAborted();
      if (!this.activeClasses) {
        const result = await this.getResultsSource().getClasses({ signal });
        signal.throwIfAborted();
        this.activeClasses = result.data.classes;
      }
    };

    AjaxViewer.prototype.pollStream = function (name, initialInterval, request, accept, minimumInterval = 0) {
      if (!this.updateAutomatically || (name === "passings" && !this.autoUpdateLastPassings))
        return Promise.resolve(null);
      const state = this.streams[name] || (this.streams[name] = {
        generation: 0, controller: null, request: null, timer: null, failures: 0,
        interval: initialInterval, error: null, needsRender: false
      });
      state.resume = () => this.pollStream(name, state.interval, request, accept, minimumInterval);
      if (state.request)
        return state.request;
      clearTimeout(state.timer);
      state.timer = null;
      const generation = state.generation;
      const controller = new AbortController();
      state.controller = controller;
      let retryAfter = 0;
      const current = () => state.generation === generation && !controller.signal.aborted;
      state.request = Promise.resolve().then(() => request(controller.signal)).then(result => {
        if (!current())
          return null;
        const retryRender = state.needsRender;
        state.needsRender = true;
        accept(result, retryRender);
        state.needsRender = false;
        const minimum = typeof minimumInterval === "function" ? minimumInterval() : minimumInterval;
        state.interval = result.meta.pollAfterMs > 0 ?
          Math.max(minimum, result.meta.pollAfterMs) : 0;
        state.failures = 0;
        state.error = null;
        return result;
      }).catch(error => {
        if (!current())
          return null;
        state.error = error;
        state.failures++;
        retryAfter = error.retryAfterMs ?? 0;
        console.error("Failed to load " + name + ":", error);
        return null;
      }).finally(() => {
        if (!current())
          return;
        state.controller = null;
        state.request = null;
        const pollsHistorical = name === "runners" ||
          (name === "radio" && this.radioSelection?.kind === "registration");
        if (this.updateAutomatically && (name !== "passings" || this.autoUpdateLastPassings) &&
            (pollsHistorical || this.isCompToday()) && state.interval > 0) {
          const delay = Math.min(state.interval * 2 ** Math.max(0, state.failures - 1),
            Math.max(state.interval, 60000));
          const schedule = remaining => {
            const wait = Math.min(remaining, 2147483647);
            state.timer = setTimeout(() => {
              if (state.generation !== generation)
                return;
              if (remaining > wait)
                schedule(remaining - wait);
              else {
                state.timer = null;
                this.pollStream(name, state.interval, request, accept, minimumInterval);
              }
            }, wait);
          };
          schedule(Math.max(delay, retryAfter));
        }
      });
      return state.request;
    };
    // Update the classlist
    AjaxViewer.prototype.getResultsSource = function () {
      if (!this.resultsSource)
        this.resultsSource = LiveResults.createSource({
          provider: this.Time4oServer ? "time4o" : this.EmmaServer ? "emma" : "liveres",
          baseUrl: this.apiURL, competitionId: this.competitionId, language: this.language,
          radioBaseUrl: this.radioURL,
          pollAfterMs: this.classUpdateInterval,
          normalizeTime4oClasses: this.Time4oClassesToLiveres?.bind(this),
          normalizeTime4oRunners: this.Time4oEntryListToLiveres?.bind(this),
          normalizeEmmaPassings: payload => ({ ...payload, status: "OK",
            passings: payload.passings.map(passing => ({ ...passing, status: 0, runnerName: passing.name,
              passtime: this.formatTime(passing.wallClock, 0, false, true, true, true),
              time: this.formatTime(passing.time, 0, this.showTenthOfSecond, true, false) })) }),
          normalizeTime4oResults: this.Time4oResultsToLiveres?.bind(this),
          normalizeTime4oClub: this.Time4oClubResultsToLiveres?.bind(this)
        });
      return this.resultsSource;
    };


    AjaxViewer.prototype.updateClassList = function (first = false) {
      clearTimeout(this.classUpdateTimer);
      this.classUpdateTimer = null;
      if (!this.updateAutomatically)
        return Promise.resolve(null);
      this.classListFirst = first || this.classListFirst;
      if (this.classListRequest)
        return this.classListRequest;
      this.inactiveTimer += this.classUpdateInterval / 1000;
      const controller = new AbortController();
      this.classListController = controller;
      let retryAfterMs = 0;
      this.classListRequest = Promise.resolve()
        .then(() => this.getResultsSource().getClasses({ signal: controller.signal }))
        .then(result => {
          if (this.classListController !== controller || controller.signal.aborted)
            return null;
          this.classUpdateInterval = result.meta.pollAfterMs;
          this.classListError = null;
          this.classListFailures = 0;
          if (result.changed)
            this.classListNeedsRender = true;
          if (this.classListNeedsRender || this.classListFirst) {
            this.handleUpdateClassListResponse(result.data, this.classListFirst);
            this.classListNeedsRender = false;
            this.classListFirst = false;
          }
          return result;
        })
        .catch(error => {
          if (this.classListController !== controller || controller.signal.aborted)
            return null;
          this.classListError = error;
          this.classListFailures++;
          retryAfterMs = error.retryAfterMs ?? 0;
          console.error("Failed to load competition classes:", error);
          return null;
        })
        .finally(() => {
          if (this.classListController !== controller)
            return;
          this.classListController = null;
          this.classListRequest = null;
          if (this.updateAutomatically && this.isCompToday() && this.classUpdateInterval > 0) {
            const delay = Math.min(this.classUpdateInterval * 2 ** Math.max(0, this.classListFailures - 1),
              Math.max(this.classUpdateInterval, 60000));
            // Browser timers overflow above their signed 32-bit delay limit.
            const schedule = remaining => {
              const wait = Math.min(remaining, 2147483647);
              this.classUpdateTimer = setTimeout(() => {
                if (remaining > wait)
                  schedule(remaining - wait);
                else
                  this.updateClassList();
              }, wait);
            };
            schedule(Math.max(delay, retryAfterMs));
          }
        });
      return this.classListRequest;
    };


    AjaxViewer.prototype.handleUpdateClassListResponse = function (data, first) {
      if (data != null && data.status == "OK") {
        if (this.Time4oServer)
          this.activeClasses = data.classes;
        this.courseNames = data.courses;
        if (data.infotext)
          $('#divInfoText').html(data.infotext);
        if (!data.classes || !Array.isArray(data.classes) || data.classes.length == 0)
          $('#resultsHeader').html("<b>" + this.resources["_NOCLASSESYET"] + "</b>");
        if (data.classes != null) {
          data.classes = this.sortClasses(data.classes);
          this.courses = {};
          this.relayClasses = [];
          var classes = data.classes;
          var str = "";
          var nClass = classes.length;
          var relayNext = false;
          var leg = 0;
          var sprintNext = false;
          var shiftHeat = false;
          var elitLast = false;

          const sprintRe = this.Time4oServer ? /\b(KV|SE)\s*\d+|Finale|NM KO Tot(al|alt)/ :
            /\|\s*(Prolog|Kvart|Semi|Finale)/; "";
          const sprintCleanRe = this.Time4oServer ? /[\s-]+|(KV|SE)\s*\d+|Finale$|NM KO Tot(al|alt)$/g :
            /\|\s*(Prolog|Kvart|Semi|Finale)\s*\d*/g;
          const sprintURLRe = this.Time4oServer ? /(KV|SE)\s*\d+|Finale$|NM KO Tot(al|alt)$/g :
            /\|\s*(Prolog|Kvart|Semi|Finale)\s*\d*/g;
          const sprintPrRe = this.Time4oServer ? /\bPR\s*\d+$/ : /\|\s*Prolog/;
          const sprintKvRe = this.Time4oServer ? /\bKV\s*\d+$/ : /\|\s*Kvart/;
          const sprintSeRe = this.Time4oServer ? /\bSE\s*\d+$/ : /\|\s*Semi/;
          const sprintFiRe = this.Time4oServer ? /\bFinale$/ : /\|\s*Finale/;

          for (var i = 0; i < nClass; i++) {
            var className = classes[i].className;
            var classNameNext = (i == nClass - 1 ? "" : classes[i + 1].className);
            this.courses[className] = (classes[i].courses != undefined ? classes[i].courses : []);
            var relay = relayNext;
            var sprint = sprintNext;
            var classNameURL = className.replace('\'', '\\\'');
            if (className && className.length > 0) {
              className = this.classShort(className);
              var classNameClean = className.replace(/-[0-9]{1,2}$|-All$/, '');
              var LegNoStr = className.match(/-[0-9]{1,2}$/);
              var LegNo = parseInt((LegNoStr != null ? -LegNoStr[0] : 0), 10);
              var classNameCleanNext = "";
              var LegNoNext = 0;

              if (i < (nClass - 1)) { // Relay
                classNameCleanNext = classNameNext.replace(/-[0-9]{1,2}$/, '');
                LegNoStr = classNameNext.match(/-[0-9]{1,2}$/);
                LegNoNext = parseInt((LegNoStr != null ? -LegNoStr[0] : 0), 10);
              }

              // Relay
              if (classNameClean == classNameCleanNext && LegNoNext == LegNo + 1) {
                if (!relay) { // First class in relay 
                  if (this.EmmaServer)
                    str += "<b> " + classNameClean + "</b><br>&nbsp;";
                  else {
                    var classNameLink = (this.Time4oServer ? classNameURL : classNameURL.replace(/-[0-9]{1,2}$/, ''));
                    str += "<a href=\"javascript:LiveResults.Instance.viewRelayResults('" + classNameLink
                      + "')\" style=\"text-decoration: none\"><b> " + classNameClean + "</b></a><br>&nbsp;";
                  }
                  leg = 0;
                }
                relay = true;
                relayNext = true;
              }
              else { // Check for sprint
                relayNext = false;
                if (sprintRe.test(className) || sprintRe.test(classNameNext)) {
                  var classNameCleanSprint = classNameURL.replace(sprintCleanRe, '');
                  var classNameURLSprint = classNameURL.replace(sprintURLRe, ' ');

                  if (!sprint) // First class in sprint or new class
                    str += "<a href=\"javascript:LiveResults.Instance.chooseClass('plainresultsclass_" + classNameCleanSprint +
                      "')\" style=\"text-decoration: none\"><b>" + this.classShort(classNameURLSprint) + "</b></a><br>&nbsp;";
                  sprint = true;

                  var classNameCleanSprintNext = classNameNext.replace(sprintCleanRe, '');
                  sprintNext = (classNameCleanSprintNext == classNameCleanSprint);

                  if (i < (nClass - 1) && (
                    sprintPrRe.test(className) ||
                    !sprintKvRe.test(className) && sprintKvRe.test(classNameNext) ||
                    sprintKvRe.test(className) && !sprintKvRe.test(classNameNext) ||
                    sprintSeRe.test(className) && !sprintSeRe.test(classNameNext)))
                    shiftHeat = true;
                  else
                    shiftHeat = false;
                }
              }

              // Relay view
              if (relay) {
                this.relayClasses.push(classes[i].className);
                var legText = "";
                leg += 1;
                if (leg > 1 && (leg - 1) % 3 == 0) // Line shift every 3 legs
                  str += "<br>&nbsp;"
                if (className.replace(classNameClean, '') == "-All")
                  legText = "&#9398";
                else
                  legText = "<span style=\"font-size:1.2em\">&#" + (10111 + leg) + ";</span>";
                str += "<a href=\"javascript:LiveResults.Instance.chooseClass('" + classNameURL + "')\" style=\"text-decoration: none\"> " + legText + "</a>";
                if (!relayNext)
                  str += "<br>";
              }
              else if (sprint) {
                var isHeat = sprintRe.test(className);
                var heatStr = className.match(/ \d+$/);
                var heat = parseInt((heatStr != null ? heatStr[0] : 0), 10);
                if (isHeat && heat > 1 && (heat - 1) % 4 == 0) // Line shift every 4 heat
                  str += "<br>&nbsp;"
                const isKvart = sprintKvRe.test(className);
                const isSemi = sprintSeRe.test(className);
                const isFinal = sprintFiRe.test(className);
                const isKoTotal = /NM KO Tot(?:al|alt)/.test(className);

                if (isKvart)
                  heatText = "K" + (heat > 0 ? heat : "");
                else if (isSemi)
                  heatText = "S" + (heat > 0 ? heat : "");
                else if (isFinal)
                  heatText = (this.Time4oServer ? "Finale" : "F") + (heat > 0 ? heat : "");
                else if (isKoTotal)
                  heatText = "Total";
                else
                  heatText = "Prolog";
                str += "<a href=\"javascript:LiveResults.Instance.chooseClass('" + classNameURL + "')\" style=\"text-decoration: none\"> " + heatText + "</a>";
                if (!sprintNext)
                  str += "<hr>";
                else if (shiftHeat)
                  str += "<br>&nbsp;";
              }
              else {
                var elit = (className.toLowerCase().match(/(-e| e|\d+e|elite|wre|nm)(\s*\d*)$/) != null);
                if (!elit && elitLast && !this.EmmaServer)
                  str += "<hr>";
                str += "<a href=\"javascript:LiveResults.Instance.chooseClass('" + classNameURL + "')\">" + className + "</a><br>";
                elitLast = elit;
              }
            }
          };
          if (!this.EmmaServer) {
            str += "<hr><a href=\"javascript:LiveResults.Instance.chooseClass('plainresults')\" style=\"text-decoration: none\">Alle klasser</a>";
            str += "<br><a href=\"javascript:LiveResults.Instance.chooseClass('startlist')\" style=\"text-decoration: none\">Startliste</a>";
            if (this.isMultiDayEvent)
              str += "<br><a href=\"javascript:LiveResults.Instance.chooseClass('plainresultstotal')\" style=\"text-decoration: none\">" + this.resources["_TOTAL"] + "</a>";
          }
          if (this.showCourseResults && data.courses != undefined) {
            str += "<hr></nowrap>";
            for (var i = 0; i < this.courseNames.length; i++) {
              str += "<a href=\"javascript:LiveResults.Instance.chooseClass('course::" + this.courseNames[i].No + "')\">" + this.courseNames[i].Name + "</a><br>";
            }
          }

          str += "</nowrap>";
          if (first) // Open class list if first time update
            $('#classColumnContent').removeClass('closed').addClass('open');
          $("#" + this.classesDiv).html(str);
          if (!this.Time4oServer && !this.EmmaServer) {
            $("#numberOfRunnersTotal").html(data.numberOfRunners);
            $("#numberOfRunnersStarted").html(data.numberOfStartedRunners);
            $("#numberOfRunnersFinished").html(data.numberOfFinishedRunners);
          }
        }
      }
    };


    // Update runner count display in class header (e.g. "(14/21)")
    AjaxViewer.prototype.updateClassRunnerCount = function (results) {
      if (!results || results.length === 0) {
        $('#classRunnerCount').html('');
        return;
      }
      var total = results.length;
      var finished = results.filter(function (r) { return r.status != 9 && r.status != 10; }).length;
      $('#classRunnerCount').html('(' + finished + '/' + total + ')');
    };


    // Update best split times
    AjaxViewer.prototype.updateClassSplitsBest = function (data) {
      if (data != null && data.status == "OK" && data.results != null) {
        var classSplits = data.splitcontrols;
        var classSplitsBest = new Array(this.curClassNumSplits + 1);
        for (var i = 0; i < classSplitsBest.length; i++) {
          classSplitsBest[i] = new Array(1).fill(0);
        }

        // Fill in finish times
        var j = 0;
        for (var i = 0; i < data.results.length; i++) {
          if (data.results[i].place != undefined && data.results[i].place > 0 || data.results[i].place == "=") {
            if (this.curClassIsRelay) // start time + leg time (add 24 h if starttime between 00:00 and 06:00)
            {
              var startTime = data.results[i].start + (data.results[i].start < 6 * 3600 * 100 ? 24 * 3600 * 100 : 0);
              classSplitsBest[this.curClassNumSplits][j] = startTime + data.results[i].splits[classSplits[classSplits.length - 1].code];
            }
            else
              classSplitsBest[this.curClassNumSplits][j] = parseInt(data.results[i].result);
            j++;
          }
        }
        classSplitsBest[this.curClassNumSplits].sort(function (a, b) { return a - b; });

        // Fill in split times
        if (this.curClassNumSplits > 0) {
          var spRef;
          for (var sp = 0; sp < this.curClassNumSplits; sp++) {
            j = 0;
            spRef = this.splitRef(sp);
            for (var i = 0; i < data.results.length; i++) {
              if (data.results[i].splits[classSplits[spRef].code + "_place"] != undefined && data.results[i].splits[classSplits[spRef].code + "_place"] > 0
                && data.results[i].splits[classSplits[spRef].code] != "") {
                if (this.curClassIsRelay) // If relay, store pass time stamp instead of used time. Using leg time and start time
                // (add 24 h if starttime between 00:00 and 06:00)
                {
                  var startTime = data.results[i].start + (data.results[i].start < 6 * 3600 * 100 ? 24 * 3600 * 100 : 0);
                  classSplitsBest[sp][j] = startTime + data.results[i].splits[classSplits[spRef - 1].code];
                }
                else
                  classSplitsBest[sp][j] = data.results[i].splits[classSplits[spRef].code];
                j++;
              }
            }
            classSplitsBest[sp].sort(function (a, b) { return a - b; });
          }
        }
        this.curClassSplitsBests = classSplitsBest;
      }
    };


    AjaxViewer.prototype.checkForMassStart = function (data) {
      var isMassStart = false;
      if (data != null && data.status == "OK" && data.results != null) {
        var firstStart = 0;
        var lastStart = 999;
        var first = true;
        for (var i = 0; i < data.results.length; i++) {
          if (data.results[i].start != undefined && data.results[i].start > 0) {
            if (first) {
              first = false;
              firstStart = data.results[i].start;
              lastStart = data.results[i].start;
            }
            else {
              firstStart = Math.min(data.results[i].start, firstStart);
              lastStart = Math.max(data.results[i].start, lastStart);
            }
          }
        }
        isMassStart = (lastStart - firstStart < 100);
      }
      return isMassStart;
    };


    // Quality check of radio controls and estimate missing passing times
    AjaxViewer.prototype.checkRadioControls = function (data) {
      if (data == null || data.status != "OK" || data.results == null || this.curClassIsLapTimes || this.curClassIsUnranked)
        return;

      var classSplits = data.splitcontrols;
      if (classSplits.length == 0)
        return;

      const validateLim = 0.333;  // Fraction of runners with split to set split to OK
      const minNum = 3;           // Minimum numbers of runners to set split to BAD
      const sprintTimeLim = 90;   // Max time (seconds) from last to finish to trigger shortSprint setting

      this.updateResultVirtualPosition(data.results);
      var numRunners = data.results.length;
      var runnerOK = new Array(numRunners).fill(true);
      var laterSplitOKj = new Array(numRunners).fill(false);
      var shiftedSplits = new Array(numRunners).fill(false);
      var raceOK = true;

      // Check quality of split controls
      var OKSum;
      var statusN;
      var classSplitsStatus = new Array(this.curClassNumSplits).fill(1);
      for (var sp = this.curClassNumSplits - 1; sp >= 0; sp--) {
        OKSum = 0;
        statusN = 0;
        for (var j = 0; j < numRunners; j++) {
          if (data.results[j].status != 0 && data.results[j].status != 9 && data.results[j].status != 10)
            continue;

          var finishOK = (data.results[j].place != undefined && data.results[j].place > 0 || data.results[j].place == "=");
          if (sp == (this.curClassNumSplits - 1) && finishOK)
            laterSplitOKj[j] = true;

          var spRef = this.splitRef(sp);
          var split = parseInt(data.results[j].splits[classSplits[spRef].code]);
          var finishTime = (finishOK ? parseInt(data.results[j].result) : 360000000); // 1000 h
          if (isNaN(split) && laterSplitOKj[j]) { // Split does not exist and missing split detected
            statusN++;
            runnerOK[j] = false;
            raceOK = false;
          }
          else if (split < 0 || split > finishTime) { // Remove split if negative or longer than finish time
            statusN++;
            data.results[j].splits[classSplits[spRef].code] = "";
            data.results[j].splits[classSplits[spRef].code + "_changed"] = "";
            runnerOK[j] = false;
            raceOK = false;
          }
          else if (!isNaN(split)) { // Split exists and time is OK
            statusN++;
            OKSum++;
            laterSplitOKj[j] = true;
          }
        }
        var statusAvg = (statusN >= minNum ? OKSum / statusN : 1);
        classSplitsStatus[sp] = (statusAvg > validateLim ? statusAvg : 0);
      }
      this.curClassSplitsStatus = classSplitsStatus;

      // Calculate split fractions and sprint times per runner
      var splitFracRunner = Array.from(
        { length: this.curClassNumSplits },
        () => new Array(numRunners).fill(null)
      );
      var splitFrac;
      var prevSplit;
      var nextSplit;
      var startTime;
      var sprintTimeSum = 0;
      var sprintTimeNum = 0;

      for (var j = 0; j < numRunners; j++) {
        if (data.results[j].status != 0 && data.results[j].status != 9 && data.results[j].status != 10)
          continue;
        nextSplit = null;
        startTime = (this.curClassIsRelay ? parseInt(data.results[j].splits[0]) : 0);
        if (data.results[j].place != undefined && data.results[j].place > 0 || data.results[j].place == "=") // Finish time
          nextSplit = parseInt(data.results[j].result);
        for (var sp = this.curClassNumSplits - 1; sp >= 0; sp--) {
          if (classSplitsStatus[sp] == 0) // Bad split
            continue;
          var spRef = this.splitRef(sp);
          split = parseInt(data.results[j].splits[classSplits[spRef].code]);
          if (!isNaN(split)) { // Split exist
            if (sp == this.curClassNumSplits - 1 && nextSplit != null && nextSplit > split) { // last split time
              sprintTimeSum += nextSplit - split;
              sprintTimeNum++;
            }
            var spPrev = sp - 1;
            while (classSplitsStatus[spPrev] == 0 && spPrev >= 0)
              spPrev--;
            var spPrevRef = this.splitRef(spPrev);
            prevSplit = (spPrevRef >= 0 ? parseInt(data.results[j].splits[classSplits[spPrevRef].code]) : startTime);
            if (nextSplit != null && nextSplit <= split || prevSplit != null && split <= prevSplit)
              splitFracRunner[sp][j] = -1;
            else
              splitFracRunner[sp][j] = (nextSplit != null && prevSplit != null ? (split - prevSplit) / (nextSplit - prevSplit) : null);
            nextSplit = split;
          }
          else { // Split does not exist
            nextSplit = null;
            splitFracRunner[sp][j] = null;
          }
        }
      }

      // Check if sprint is short
      if (sprintTimeNum > 0) {
        var sprintTimeAvg = sprintTimeSum / sprintTimeNum;
        this.shortSprint = (sprintTimeAvg > 0 && sprintTimeAvg < sprintTimeLim * 100);
      }
      else
        this.shortSprint = false;

      // Make parameters for split estimates
      var splitsPar = [];
      var classSplitsUpdated = new Array(classSplits.length).fill(false);

      for (var sp = 0; sp < this.curClassNumSplits; sp++) {
        if (classSplitsStatus[sp] == 0) { // Bad split
          splitsPar.push(null);
          continue;
        }

        // Median split fractions
        var numFractions = 0;
        var fractions = [];
        for (var j = 0; j < numRunners; j++) {
          if (splitFracRunner[sp][j] > 0 && splitFracRunner[sp][j] < 1) {
            fractions.push(splitFracRunner[sp][j]);
            numFractions++;
          }
        }
        if (numFractions == 0) {
          splitsPar.push(null);
          continue;
        }
        var median = this.medianFrac(fractions, 0.25);

        // Median absolute deviation
        var absdev = [];
        for (var j = 0; j < numRunners; j++) {
          if (splitFracRunner[sp][j] > 0 && splitFracRunner[sp][j] < 1) {
            absdev.push(Math.abs(splitFracRunner[sp][j] - median));
          }
        }
        var medianDev = this.medianFrac(absdev, 0.1);

        // Linear estimation (weighted least squares)
        var count = 0;
        var wSum = 0;
        var xSum = 0;
        var ySum = 0;
        var xySum = 0;
        var xxSum = 0;
        var maxFrac = 0;
        var minFrac = 1;
        var stdDev = 1.48 * medianDev;

        for (var j = 0; j < numRunners; j++) {
          if (splitFracRunner[sp][j] != null && splitFracRunner[sp][j] > 0 && splitFracRunner[sp][j] < 1) {
            var frac = splitFracRunner[sp][j];
            if (Math.abs(frac - median) <= 2 * stdDev) {
              if (frac > maxFrac) maxFrac = frac;
              if (frac < minFrac) minFrac = frac;
              var weight = (numRunners - j) / numRunners;
              count++;
              wSum += weight;
              xSum += j * weight;
              ySum += frac * weight;
              xxSum += j * j * weight;
              xySum += j * frac * weight;
            }
          }
        }

        // Calculate estimation parameters
        var a = 0;
        var b = null;
        if (count >= 1) {
          a = (count >= 2 ? (wSum * xySum - xSum * ySum) / (wSum * xxSum - xSum * xSum) : 0);
          b = (ySum - a * xSum) / wSum;
        }

        splitsPar.push({
          median: median,
          medianDev: medianDev,
          numFractions: numFractions,
          a: a,
          b: b,
          max: maxFrac,
          min: minFrac
        });
      }

      // Check if class has multipass type splits
      var multiPass = false;
      if (!this.curClassIsRelay && !this.curClassIsLapTimes) {
        for (var sp1 = 0; sp1 < this.curClassNumSplits - 1; sp1++) {
          var code1 = classSplits[sp1].code;
          for (var sp2 = sp1 + 1; sp2 < this.curClassNumSplits; sp2++) {
            var code2 = classSplits[sp2].code;
            if ((code2 - code1) % 1000 == 0) {
              multiPass = true;
              break;
            }
          }
        }
      }

      // Shift split times if splits are missing when multi-pass type
      if (multiPass && !raceOK) {
        // Calculate nominal split fractions as fraction of total time
        var splitFracNom = new Array(this.curClassNumSplits).fill(1);
        var lastFrac = 1;
        for (var sp = this.curClassNumSplits - 1; sp >= 0; sp--) {
          if (classSplitsStatus[sp] == 0 || splitsPar[sp] == null)
            continue;
          var X = splitsPar[sp].median;
          for (var spi = sp - 1; spi >= 0; spi--) {
            if (classSplitsStatus[spi] == 0) // Bad split
              continue;
            X = splitsPar[spi].median / (1 - X * (1 - splitsPar[spi].median));
          }
          splitFracNom[sp] = X * lastFrac;
          lastFrac = splitFracNom[sp];
        }

        // Shift split times if splits are missing when multi-pass type
        for (var j = 0; j < numRunners; j++) {
          if (runnerOK[j])
            continue;
          var finishOK = (data.results[j].place != undefined && data.results[j].place > 0 || data.results[j].place == "=");
          var finishTime = parseInt(data.results[j].result);
          if (!finishOK || finishTime <= 0)
            continue;
          for (var sp = this.curClassNumSplits - 1; sp >= 0; sp--) {
            var spRef = this.splitRef(sp);
            split = parseInt(data.results[j].splits[classSplits[spRef].code]);
            if (isNaN(split)) {
              var splitCode = classSplits[spRef].code;
              var spliti = NaN;
              var spi = sp - 1;
              var spRefi;
              var splitCodei;
              while (spi >= 0) {
                spRefi = this.splitRef(spi);
                splitCodei = classSplits[spRefi].code;
                if ((splitCode - splitCodei) % 1000 == 0) {
                  spliti = parseInt(data.results[j].splits[splitCodei]);
                  if (!isNaN(spliti))
                    break;
                }
                spi--;
              }
              if (spi >= 0) { // A matching split exists
                var bestFitDev = Math.abs(spliti / finishTime - splitFracNom[spi]);
                var bestFitSpi = spi;
                for (var spj = spi + 1; spj <= sp; spj++) {
                  var spRefj = this.splitRef(spj);
                  var splitCodej = classSplits[spRefj].code;
                  var splitDevSpj = Math.abs(spliti / finishTime - splitFracNom[spj]);
                  if (splitDevSpj < bestFitDev && (splitCode - splitCodej) % 1000 == 0) {
                    bestFitSpi = spj;
                    bestFitDev = splitDevSpj;
                  }
                }
              }
              if (bestFitSpi == sp) { // Best fit is to move split time to current split
                data.results[j].splits[splitCode] = data.results[j].splits[splitCodei];
                data.results[j].splits[splitCode + "_changed"] = 0;
                data.results[j].splits[splitCode + "_status"] = 0;
                data.results[j].splits[splitCodei] = undefined;
                classSplitsUpdated[sp] = true;
                classSplitsUpdated[spj] = true;
                shiftedSplits[j] = true;
              }
            }
          }
        }
      }

      // Loop through all runners and remove unlikely short split times
      const placeLimit = 3;     // Only top splits considered
      const minNumFrac = 5;     // Minumum number of fractions to set unlikely split
      const minDev = 0.15;  // Minimum deviation from median fraction to set unlikely split
      const stdFactor = 1.48;  // Conversion from abs median deviation to standard deviation
      for (var j = 0; j < numRunners; j++) {
        if (shiftedSplits[j] || data.results[j].status != 0 && data.results[j].status != 9 && data.results[j].status != 10)
          continue;
        for (var sp = this.curClassNumSplits - 1; sp >= 0; sp--) {
          // Too few, bad or none existing split
          if (splitsPar[sp] == null || splitsPar[sp].numFractions < minNumFrac || classSplitsStatus[sp] == 0 || splitFracRunner[sp][j] == null)
            continue;
          var spRef = this.splitRef(sp);
          var splitCode = classSplits[spRef].code;
          if (data.results[j].splits[splitCode + "_place"] > placeLimit)
            continue;
          // Calculate limit for unlikely split based on estimaed std dev and apporiximate Stundent t value at 99.9% confidence
          var devLimit = Math.max(minDev, stdFactor * splitsPar[sp].medianDev * Math.exp(1.19 + 1.5 * Math.exp(-0.14 * (splitsPar[sp].numFractions - 1))));
          var splitFrac = Math.max(splitsPar[sp].min, Math.min(splitsPar[sp].max, splitsPar[sp].a * j + splitsPar[sp].b));
          if (splitFrac - splitFracRunner[sp][j] > devLimit) {
            data.results[j].splits[classSplits[spRef].code] = "";
            data.results[j].splits[classSplits[spRef].code + "_changed"] = "";
            classSplitsUpdated[spRef] = true;
            runnerOK[j] = false;
            raceOK = false;
          }
        }
      }

      if (raceOK)
        return;

      // Loop through all runners and insert estimated times where needed
      for (var j = 0; j < numRunners; j++) {
        if (runnerOK[j])
          continue;
        var nextSplit = null;
        startTime = (this.curClassIsRelay ? parseInt(data.results[j].splits[0]) : 0);

        // Initialize with finish time
        var finishTime = null;
        if (data.results[j].place != undefined && data.results[j].place > 0 || data.results[j].place == "=") {
          finishTime = parseInt(data.results[j].result);
          nextSplit = finishTime;
        }

        for (var sp = this.curClassNumSplits - 1; sp >= 0; sp--) {
          if (classSplitsStatus[sp] == 0) // Bad split
            continue;
          var prevSplit = NaN;
          var spRef = this.splitRef(sp);
          split = parseInt(data.results[j].splits[classSplits[spRef].code]);
          if (!isNaN(split)) // Split exist
            nextSplit = split;
          else if (splitsPar[sp] == null) // No split and no parameters
            nextSplit = 0;
          else {  // No split but estimate parameters exist, calculate and insert estimated split        
            var x = [];
            var spPrev = sp;
            while (isNaN(prevSplit) && spPrev >= 0) // Find first of previous splits that exist
            {
              if (classSplitsStatus[spPrev] > 0)
                x.push(Math.max(splitsPar[spPrev].min, Math.min(splitsPar[spPrev].max, splitsPar[spPrev].a * j + splitsPar[spPrev].b)));
              spPrev--;
              var spPrevRef = this.splitRef(spPrev);
              prevSplit = (spPrevRef >= 0 ? parseInt(data.results[j].splits[classSplits[spPrevRef].code]) : startTime);
            }
            var X = x[x.length - 1];
            for (var i = x.length - 2; i >= 0; i--)
              X = x[i] / (1 - X * (1 - x[i])); // Recursive formula for aggregated fraction

            if (nextSplit > 0 && !isNaN(prevSplit) && X > 0) {
              classSplitsUpdated[spRef] = true;
              split = Math.round((X * nextSplit + (1 - X) * prevSplit) / 100) * 100;
              nextSplit = split;

              data.results[j].splits[classSplits[spRef].code] = split;
              data.results[j].splits[classSplits[spRef].code + "_estimate"] = true;
              data.results[j].splits[classSplits[spRef].code + "_changed"] = 0;
              data.results[j].splits[classSplits[spRef].code + "_status"] = 0;

              if (this.curClassIsRelay) // Leg time
              {
                classSplitsUpdated[spRef - 1] = true;
                data.results[j].splits[classSplits[spRef].code + 100000] = split - startTime;
                data.results[j].splits[(classSplits[spRef].code + 100000) + "_estimate"] = true;
                data.results[j].splits[(classSplits[spRef].code + 100000) + "_changed"] = 0;
                data.results[j].splits[(classSplits[spRef].code + 100000) + "_status"] = 0;
              }
            }
          }
        }
      }
      this.updateSplitPlaces(data, classSplitsUpdated);
    }


    // Update split places and timeplus 
    AjaxViewer.prototype.updateSplitPlaces = function (data, updateSplits) {
      var classSplits = data.splitcontrols;
      for (var sp = 0; sp < classSplits.length; sp++) {
        if (!updateSplits[sp])
          continue;

        data.results.sort(this.splitSort(sp, classSplits));

        var splitPlace = 1;
        var curSplitPlace = 1;
        var curSplitTime = "";
        var bestSplitTime = -1;
        var bestSplitKey = -1;
        var secondBest = false;

        for (var j = 0; j < data.results.length; j++) {
          var spTime = "";
          var status = 0;
          if (data.results[j].splits["999_status"] != undefined && classSplits[sp].code > 100000) // leg times
            status = data.results[j].splits["999_status"];
          else
            status = data.results[j].status;

          const spVal = data.results[j].splits[classSplits[sp].code];
          if (spVal != undefined && spVal !== "") {
            spTime = spVal;
            if (bestSplitTime < 0 && (status == 0 || status == 9 || status == 10)) {
              bestSplitTime = spTime;
              bestSplitKey = j;
            }
          }

          if (spTime !== "") {
            data.results[j].splits[classSplits[sp].code + "_timeplus"] = spTime - bestSplitTime;
            if (!secondBest && bestSplitKey > -1 && j != bestSplitKey && (status == 0 || status == 9 || status == 10)) {
              data.results[bestSplitKey].splits[classSplits[sp].code + "_timeplus"] = bestSplitTime - spTime;
              secondBest = true;
            }
          }
          else
            data.results[j].splits[classSplits[sp].code + "_timeplus"] = -2;

          if (curSplitTime !== spTime)
            curSplitPlace = splitPlace;

          if (status == 0 || status == 9 || status == 10) {
            if (spTime !== "") {
              curSplitTime = spTime;
              data.results[j].splits[classSplits[sp].code + "_place"] = curSplitPlace;
              splitPlace++;
            }
          }
          else if (status == 13) {
            if (spTime !== "")
              data.results[j].splits[classSplits[sp].code + "_place"] = "F";
          }
          else {
            data.results[j].splits[classSplits[sp].code + "_place"] = "-";
            data.results[j].splits[classSplits[sp].code + "_status"] = status;
          }
        }
      }
    }


    // Sort function for passing times
    AjaxViewer.prototype.splitSort = function (split, classSplits) {
      return function (a, b) {
        var aVal = a.splits[classSplits[split].code];
        var bVal = b.splits[classSplits[split].code];
        var aUndefined = (aVal == undefined || aVal === "");
        var bUndefined = (bVal == undefined || bVal === "");
        if (!aUndefined && !bUndefined) {
          if (aVal != bVal)
            return (aVal < bVal ? -1 : 1);
          else
            return 0;
        }
        if (aUndefined && !bUndefined)
          return 1;
        if (!aUndefined && bUndefined)
          return -1;
        if (aUndefined && bUndefined)
          return 0;
      }
    }


    AjaxViewer.prototype.setQualLimit = function (className) {
      const classInfo = this.activeClasses?.find(c => c.className === className) ?? null;
      let qualLim = null;
      if (this.qualLimits == null && (classInfo == null || classInfo.qualificationLimit == null)) {
        qualLim = -1;
      }
      else if (classInfo != null && classInfo.qualificationLimit != null) {
        qualLim = classInfo.qualificationLimit;
      }
      else {
        let index = -1;
        if (this.qualClasses != null) {
          index = this.qualClasses.findIndex(pattern =>
            className.includes(pattern)
          );
        }
        qualLim = this.qualLimits[(index == -1 ? this.qualLimits.length - 1 : index)];
      }
      return qualLim;
    }


    // Update qualification markings
    AjaxViewer.prototype.updateQualLimMarks = function (results, qualLim) {
      if (qualLim == null || qualLim <= 0)
        return;

      var lastPos = -1;
      var curPos = -1;
      var instaRanked = false;
      var limitSet = false;
      var qualNo = 0;

      if (qualLim < 1) {// If given as a fraction of started runners
        let numDNS = 0;
        for (let i = 0; i < results.length; i++) {
          if (results[i].status == 1)
            numDNS++;
        }
        qualNo = Math.ceil(qualLim * (results.length - numDNS));
      } else
        qualNo = qualLim;

      for (let i = 0; i < results.length; i++) {
        lastPos = curPos;
        curPos = results[i].place;
        if (results[i].virtual_position != i)
          instaRanked = true;
        if ((!limitSet) && (this.rankedStartlist || !this.rankedStartlist && results[i].progress > 0) &&
          (curPos == "-" && results[i].virtual_position <= qualNo - 1 ||
            !instaRanked && results[i].virtual_position > qualNo - 1 && curPos != lastPos ||
            instaRanked && results[i].virtual_position == qualNo)) {
          limitSet = true;
          if (results[i].DT_RowClass == "yellow_row" || results[i].DT_RowClass == "yellow_row_fnq")
            results[i].DT_RowClass = "yellow_row_fnq";
          else
            results[i].DT_RowClass = "firstnonqualifier";
        }
        else {
          if (results[i].DT_RowClass == "yellow_row" || results[i].DT_RowClass == "yellow_row_fnq")
            results[i].DT_RowClass = "yellow_row";
          else
            results[i].DT_RowClass = "nostyle";
        }
        if (curPos == "" || curPos == '<span class="pulsing">◉</span>')
          curPos = "-";
      }
    };


    // Convert from split render number to split data 
    AjaxViewer.prototype.splitRef = function (sp) {
      if (this.curClassIsRelay)
        return sp * 2 + 2;
      else if (this.curClassLapTimes)
        return sp * 2 + 1;
      else
        return sp;
    }


    // Convert from split data number to render number
    AjaxViewer.prototype.refSplit = function (spRef) {
      if (this.curClassIsRelay)
        return Math.floor((spRef - 1) / 2);
      else if (this.curClassLapTimes)
        return Math.floor(spRef / 2);
      else
        return spRef;
    }


    // Updated predicted times
    AjaxViewer.prototype.updatePredictedTimes = function (timesOnly = false) {
      var curClassActive = false;
      if (this.currentTable != null && this.curClassName != null && this.updateAutomatically && this.isCompToday()) {
        try {
          var dt = new Date();
          var currentTimeZoneOffset = -1 * new Date().getTimezoneOffset();
          var eventZoneOffset = ((dt.dst() ? 2 : 1) + this.eventTimeZoneDiff) * 60;
          var timeZoneDiff = eventZoneOffset - currentTimeZoneOffset;
          var time = 100 * Math.round((dt.getSeconds() + (60 * dt.getMinutes()) + (60 * 60 * dt.getHours())) - (this.serverTimeDiff / 1000) + (timeZoneDiff * 60));
          var timeServer = (dt - this.serverTimeDiff) / 1000;
          var timeDiff = 0;
          var timeDiffCol = 0;
          var highlight = false;
          var age = 0;
          var table = this.currentTable;
          var data = table.data().toArray();
          var offset = 3 + (this.curClassHasBibs ? 1 : 0) + ((this.curClassIsUnranked || this.compactView && !this.curClassLapTimes) ? 1 : 0);
          var MDoffset = (this.curClassIsCourse ? 1 : 0) + (this.isMultiDayEvent && !this.compactView && !this.curClassIsUnranked ? -1 : 0) // Multiday offset
          var rank;
          const predOffset = 1500;
          const rankedStartListMinTimeDiff = -120 * 100; // Only make a dynamic ranking the last 2 minutes before best time 
          const predRankStatusMin = 0.90; // Minimum status of split to move runners down in predicted ranking
          const predRank = true;

          var firstOKSplit = this.curClassNumSplits;
          for (var sp = 0; sp < this.curClassNumSplits; sp++) {
            if (this.curClassSplitsStatus[sp] > 0) {
              firstOKSplit = sp;
              break;
            }
          }

          if (this.isMultiDayEvent) {
            var totalTimeCol = offset + this.curClassNumSplits * 2 + (this.compactView ? 3 : 2);
            if (typeof (data[0].totalresultSave) == 'undefined') {
              for (var i = 0; i < data.length; i++)
                data[i].totalresultSave = data[i].totalresult;
            }
          }

          // *** Highlight new results and write running times***
          var tmpPredData = Array(0);
          for (var i = 0; i < data.length; i++) {
            tmpPredData.push(this.predData[i]);
            var row = table.row(i).node();

            // Single-result classes. Highlight whole line
            if (this.curClassNumSplits == 0 || (this.curClassIsUnranked && this.curClassNumSplits == 1)) {
              if (this.EmmaServer) {
                if ($(row).hasClass('new_result'))
                  $(row).addClass('red_row');
              }
              else {
                highlight = false;
                if (data[i].changed != "" && data[i].progress == 100) {
                  age = timeServer - data[i].changed;
                  highlight = (age < this.highTime);
                }
                if (highlight && !$(row).hasClass('yellow_row')) {
                  if (!$(row).hasClass('red_row') && !$(row).hasClass('new_fnq')) {
                    if (data[i].DT_RowClass != undefined && (data[i].DT_RowClass == "firstnonqualifier" || data[i].DT_RowClass == "new_fnq"))
                      $(row).addClass('new_fnq');
                    else
                      $(row).addClass('red_row');
                  }
                }
                else if ($(row).hasClass('red_row') || $(row).hasClass('new_fnq')) {
                  $(row).removeClass('red_row');
                  $(row).removeClass('new_fnq');
                }
              }
            }
            else  // Classes with split times
            {
              // Highlight finish-time
              highlight = false;
              var highlightEmma = false;
              if (this.EmmaServer && $(row).hasClass('new_result') && data[i].progress == 100) {
                highlight = true;
                highlightEmma = true;
              }
              else if (data[i].changed != "" && data[i].progress == 100) {
                age = timeServer - data[i].changed;
                highlight = (age < this.highTime);
              }

              var colFinish = offset + this.curClassNumSplits * 2;
              if (highlight && (data[i].highlight == undefined || data[i].highlight == false)) {
                data[i].highlight = true;
                if (this.compactView || this.curClassIsRelay || this.curClassLapTimes) {
                  $(table.cell(i, colFinish).node()).addClass('red_cell_sqr');
                  $(table.cell(i, colFinish + 2).node()).addClass('red_cell');
                  if (this.isMultiDayEvent) {
                    $(table.cell(i, colFinish + 3).node()).addClass('red_cell_sqr');
                    $(table.cell(i, colFinish + 5).node()).addClass('red_cell');
                  }
                }
                else {
                  $(table.cell(i, colFinish).node()).addClass('red_cell');
                  if (this.isMultiDayEvent)
                    $(table.cell(i, colFinish + 2).node()).addClass('red_cell');
                }
              }
              else if (!highlight && data[i].highlight == true) {
                data[i].highlight = false;
                if (this.compactView || this.curClassIsRelay || this.curClassLapTimes) {
                  $(table.cell(i, colFinish).node()).removeClass('red_cell_sqr');
                  $(table.cell(i, colFinish + 2).node()).removeClass('red_cell');
                  if (this.isMultiDayEvent) {
                    $(table.cell(i, colFinish + 3).node()).removeClass('red_cell_sqr');
                    $(table.cell(i, colFinish + 5).node()).removeClass('red_cell');
                  }
                }
                else {
                  $(table.cell(i, colFinish).node()).removeClass('red_cell');
                  if (this.isMultiDayEvent)
                    $(table.cell(i, colFinish + 2).node()).removeClass('red_cell');
                }
              }

              // Highlight split times
              var spRef = 0;
              var colNum = 0;
              for (var sp = this.curClassNumSplits - 1; sp >= 0; sp--) {
                if (highlightEmma)
                  break;
                spRef = this.splitRef(sp);
                colNum = offset + 2 * sp;

                highlight = false;
                if (this.EmmaServer && $(row).hasClass('new_result') && data[i].splits[this.curClassSplits[spRef].code] > 0) {
                  highlightEmma = true;
                  highlight = true;
                }
                else if (data[i].splits[this.curClassSplits[spRef].code + "_changed"] != "") {
                  age = timeServer - data[i].splits[this.curClassSplits[spRef].code + "_changed"];
                  highlight = (age < this.highTime);
                }

                if (highlight && (data[i].splits[this.curClassSplits[spRef].code + "_highlight"] == undefined ||
                  data[i].splits[this.curClassSplits[spRef].code + "_highlight"] == false)) {
                  data[i].splits[this.curClassSplits[spRef].code + "_highlight"] = true;
                  $(table.cell(i, colNum).node()).addClass('red_cell');
                }
                else if (!highlight && data[i].splits[this.curClassSplits[spRef].code + "_highlight"] == true) {
                  data[i].splits[this.curClassSplits[spRef].code + "_highlight"] = false;
                  $(table.cell(i, colNum).node()).removeClass('red_cell');
                }
              }
            }

            // *** Update predicted times ***
            if (data[i].status == 10 || data[i].status == 9) {
              curClassActive = true;
              if (data[i].start != "" && data[i].start > 0) {
                var elapsedTime = time - data[i].start;
                if (elapsedTime < -18 * 3600 * 100) // Time passed midnight (between 00:00 and 06:00)
                  elapsedTime += 24 * 3600 * 100;
                if (elapsedTime >= 0) {
                  table.cell(i, 0).data("<span class=\"pulsing\">◉</span>");

                  if (this.isMultiDayEvent && (data[i].totalstatus == 10 || data[i].totalstatus == 9) && !this.curClassIsUnranked) {
                    var elapsedTotalTime = elapsedTime + data[i].totalresultSave;
                    var elapsedTotalTimeStr = "<i>&#10092;" + this.formatTime(elapsedTotalTime, 0, false) + "&#10093;</i>";
                    if (this.curClassNumberOfRunners >= 10)
                      elapsedTotalTimeStr += "<span class=\"hideplace\">&nbsp;<i>..&#10072;</i></span>";
                    else
                      elapsedTotalTimeStr += "<span class=\"hideplace\"><i>..&#10072;</i></span>";
                    table.cell(i, totalTimeCol).data(elapsedTotalTimeStr);
                  }

                  var timeDiffStr = "";
                  var elapsedTimeStr = "<i>" + this.formatTime(elapsedTime, 0, false) + "</i>";
                  if (this.curClassSplits == null || this.curClassSplits.length == 0) {
                    // No split controls
                    if (!this.curClassIsUnranked) {
                      if (this.curClassSplitsBests[0][0] > 0) {
                        rank = this.findRank(this.curClassSplitsBests[0], elapsedTime);
                        var rankStr = "<span class=\"place\"> ";
                        if (this.curClassNumberOfRunners >= 10 && rank < 10)
                          rankStr += "&numsp;"
                        if (rank > 1)
                          rankStr += "<i>&#10072;" + rank + "&#10072;</i></span>";
                        else
                          rankStr += "<i>&#10072;..&#10072;</i></span>";
                        elapsedTimeStr += rankStr;
                        timeDiff = elapsedTime - this.curClassSplitsBests[0][0];
                        timeDiffStr = "<i>" + (timeDiff < 0 ? "-" : "+") + this.formatTime(Math.abs(timeDiff), 0, false) + "</i>";
                      }
                      else // No best time
                      {
                        timeDiff = rankedStartListMinTimeDiff - 1; // Force no dynamic ranking
                        timeDiffStr = "<span class=\"place\"><i>&#10072;..&#10072;</i></span>";
                        if (this.isMultiDayEvent && !this.compactView) {
                          timeDiffStr = "";
                          elapsedTimeStr += "<span class=\"place\"> <i>&#10072;..&#10072;</i></span>";
                        }
                      }
                      if (this.isMultiDayEvent && !this.compactView) {
                        if (this.curClassNumberOfRunners >= 10)
                          elapsedTimeStr += "<br>" + timeDiffStr + "<span class=\"place\"> &numsp;<i>&#10072;..&#10072;</i></span>";
                        else
                          elapsedTimeStr += "<br>" + timeDiffStr + "<span class=\"place\"> <i>&#10072;..&#10072;</i></span>";
                      }
                      else {
                        table.cell(i, 6 + MDoffset + (this.curClassHasBibs ? 1 : 0)).data(timeDiffStr);
                      }
                    }
                    table.cell(i, 4 + MDoffset + (this.curClassHasBibs ? 1 : 0)).data(elapsedTimeStr);

                    // Insert finish time if predict ranking is on
                    if (predRank && this.rankedStartlist && timeDiff > rankedStartListMinTimeDiff && !this.curClassIsRelay && !this.curClassLapTimes && !this.curClassIsUnranked &&
                      data[i].progress == 0 && (data[i].status == 0 || data[i].status == 9 || data[i].status == 10)) {
                      tmpPredData[i].result = Math.max(elapsedTime / (predOffset + 1), elapsedTime - predOffset);
                      tmpPredData[i].progress = 100;
                      tmpPredData[i].place = "p";
                      tmpPredData[i].status = 0;
                    }
                  }
                  else {
                    // Have split controls. Find next split to reach
                    // Insert default value being the first OK split and last OK
                    var lastOKSplit = this.curClassNumSplits;
                    nextSplit = firstOKSplit;
                    var extraSpace = "<span class=\"hideplace\"> " + (this.curClassNumberOfRunners >= 10 ? "&numsp;" : "") + "<i>&#10072;..&#10072;</i></span>";

                    for (var sp = this.curClassNumSplits - 1; sp >= 0; sp--) {
                      var spRef = this.splitRef(sp);
                      if (!isNaN(parseInt(data[i].splits[this.curClassSplits[spRef].code]))) {
                        nextSplit = lastOKSplit;
                        break;
                      }
                      if (this.curClassSplitsStatus[sp] > 0)
                        lastOKSplit = sp;
                    }

                    if (this.curClassIsUnranked) {
                      table.cell(i, offset + nextSplit * 2).data(elapsedTimeStr);
                      table.cell(i, offset + this.curClassNumSplits * 2).data("<span class=\"place\"><i>&#10072;..&#10072;</i></span>");
                    }
                    else {
                      var rankStr = "";
                      if (this.curClassSplitsBests[nextSplit][0] == 0) {
                        timeDiff = rankedStartListMinTimeDiff - 1; // Force no dynamic ranking
                        rank = 0;
                        rankStr += "<i>&#10072;..&#10072;</i></span>";
                        if (nextSplit != this.curClassNumSplits && !this.curClassIsRelay)
                          timeDiffStr = elapsedTimeStr;
                      }
                      else {
                        if (this.curClassIsRelay) {   // Add 24 h if time passed midnight (between 00:00 and 06:00)
                          timeRelay = time + (time < 6 * 3600 * 100 ? 24 * 3600 * 100 : 0);
                          timeDiff = timeRelay - this.curClassSplitsBests[nextSplit][0];
                          rank = this.findRank(this.curClassSplitsBests[nextSplit], timeRelay);
                        }
                        else {
                          timeDiff = elapsedTime - this.curClassSplitsBests[nextSplit][0];
                          rank = this.findRank(this.curClassSplitsBests[nextSplit], elapsedTime);
                        }
                        rankStr += "<i>&#10072;" + rank + "&#10072;</i></span>";
                        timeDiffStr = "<i>" + (timeDiff < 0 ? "-" : "+") + this.formatTime(Math.abs(timeDiff), 0, false) + "</i>";
                      }
                      rankStr = "<span class=\"place\"> " + (this.curClassNumberOfRunners >= 10 && rank < 10 ? "&numsp;" : "") + rankStr;

                      if (this.curClassIsRelay) {
                        elapsedTimeStr += extraSpace;
                        if (!this.compactView) {
                          timeDiffStr += rankStr;
                          if (nextSplit == this.curClassNumSplits) {
                            elapsedTimeStr = timeDiffStr + "<br>" + elapsedTimeStr;
                            timeDiffStr = "";
                          }
                          else {
                            timeDiffStr = timeDiffStr + "<br>" + elapsedTimeStr;
                            elapsedTimeStr = "";
                          }
                        }
                        else if (nextSplit != this.curClassNumSplits)
                          timeDiffStr += rankStr;
                      }
                      else {
                        if (nextSplit == this.curClassNumSplits)
                          elapsedTimeStr += rankStr;
                        else {
                          timeDiffStr += rankStr;
                          elapsedTimeStr += extraSpace;
                        }
                      }

                      // Display time diff
                      if (this.compactView || nextSplit != this.curClassNumSplits || this.curClassLapTimes) {
                        timeDiffCol = offset + nextSplit * 2 + (nextSplit == this.curClassNumSplits ? 2 : 0);
                        table.cell(i, timeDiffCol).data(timeDiffStr);
                      }

                      // Display elapsed time
                      if (!this.compactView && !this.curClassIsRelay && !this.curClassLapTimes && nextSplit == this.curClassNumSplits)
                        elapsedTimeStr += "<br>" + timeDiffStr + extraSpace;
                      table.cell(i, offset + this.curClassNumSplits * 2).data(elapsedTimeStr);

                      // Update predData: Insert current time if longer than a runner with larger index / virtual position
                      if (predRank && !this.curClassIsRelay && !this.curClassLapTimes) {
                        if (nextSplit == 0 && this.curClassSplitsStatus[0] > predRankStatusMin && this.rankedStartlist && timeDiff > rankedStartListMinTimeDiff) // First split
                        {
                          tmpPredData[i].splits[this.curClassSplits[0].code] = Math.max(elapsedTime / (predOffset + 1), elapsedTime - predOffset);
                          tmpPredData[i].progress = 100.0 * 1 / (this.curClassNumSplits + 1);
                          tmpPredData[i].place = "";
                        }
                        else {
                          for (var j = i + 1; j < data.length; j++) {
                            if (data[j].status != 0 && data[j].status != 9 && data[j].status != 10)
                              break
                            if (!this.shortSprint && nextSplit == this.curClassNumSplits && data[j].status == 0 && elapsedTime - predOffset > parseInt(data[j].result)) {   // Finish
                              tmpPredData[i].result = Math.max(elapsedTime / (predOffset + 1), elapsedTime - predOffset);
                              tmpPredData[i].progress = 100;
                              tmpPredData[i].place = "p";
                              tmpPredData[i].status = 0;
                              break;
                            }
                            if (nextSplit < this.curClassNumSplits && this.curClassSplitsStatus[nextSplit] > predRankStatusMin && parseInt(data[j].splits[this.curClassSplits[nextSplit].code]) > 0) {
                              if (elapsedTime - predOffset > parseInt(data[j].splits[this.curClassSplits[nextSplit].code])) {
                                tmpPredData[i].splits[this.curClassSplits[nextSplit].code] = elapsedTime - predOffset;
                                tmpPredData[i].progress = 100.0 * (nextSplit + 1) / (this.curClassNumSplits + 1);
                                tmpPredData[i].place = "";
                              }
                              break;
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }

          // Update virtual positions if predRank is on
          var updatedVP = false;
          if (predRank && !this.curClassIsMassStart && !this.curClassIsRelay && !this.curClassIsUnranked && !this.curClassLapTimes) {
            oldData = $.extend(true, [], data); // Take a copy before updating VP
            this.updateResultVirtualPosition(tmpPredData, false);
            for (var j = 0; j < tmpPredData.length; j++) {
              if (data[tmpPredData[j].idx].virtual_position != tmpPredData[j].virtual_position) {
                updatedVP = true;
                data[tmpPredData[j].idx].virtual_position = tmpPredData[j].virtual_position;
              }
            }
          }

          // Update table if required
          if (updatedVP) {
            this.updateQualLimMarks(data, this.qualLim);
            table.rows().invalidate();
          }

          if (updatedVP || timesOnly) {
            var dtScrollBody = $(table.table().container()).find('.dt-scroll-body');
            var savedTop = dtScrollBody.scrollTop();
            var savedLeft = dtScrollBody.scrollLeft();
            table.columns.adjust().draw();
            dtScrollBody.scrollTop(savedTop).scrollLeft(savedLeft);
          }

          if (!timesOnly) {
            if (updatedVP)
              this.animateTable(oldData, data, this.animTime, true);
            else
              this.startPredictedTimeTimer();
          }
        }
        catch {
          this.startPredictedTimeTimer();
        }
      }

      // Stop requesting updates if class not active
      if (!this.resultView && !curClassActive && !this.EmmaServer && this.curClassName != null && !this.noSplits) {
        clearTimeout(this.resUpdateTimeout);
        $('#liveIndicator').html('');
      }
    };


    //Set wether to display tenth of a second in results
    AjaxViewer.prototype.setShowTenth = function (val) {
      this.showTenthOfSecond = val;
    };


    // Returns available pixel height for the DataTable scroll body
    AjaxViewer.prototype.calculateScrollY = function () {
      var topOffset;
      if (this.currentTable) {
        var scrollBody = $(this.currentTable.table().container()).find('.dt-scroll-body');
        topOffset = scrollBody.length ? scrollBody.offset().top : $(this.currentTable.table().container()).offset().top;
      } else {
        var col = $('#' + this.resultsDiv).closest('.result-column');
        topOffset = col.length ? col.offset().top : 200;
      }
      // Reserve space for the horizontal scrollbar on desktop
      var hScrollAllowance = (this.browserType !== 1 ? 10 : 4);
      return Math.max(100, Math.floor(window.innerHeight - topOffset - hScrollAllowance));
    };


    // Update the DataTable scroll-body height to fill the remaining viewport
    AjaxViewer.prototype.updateScrollY = function () {
      if (!this.currentTable) return;
      var h = this.calculateScrollY();
      $(this.currentTable.table().container())
        .find('.dt-scroll-body')
        .css({ 'height': h + 'px', 'max-height': h + 'px' });
      this.currentTable.columns.adjust();
    };

    // Keep ETags exactly as returned by the server, including weak tags: W/"..."
    AjaxViewer.prototype._normalizeEtag = function (etag) {
      if (etag == null)
        return "";
      return String(etag).trim();
    };

    AjaxViewer.prototype._extractEtag = function (resp) {
      if (!resp)
        return "";
      var etag = resp.getResponseHeader("etag");
      return this._normalizeEtag(etag);
    };

    AjaxViewer.prototype._ifNoneMatchHeader = function (etag) {
      var normalized = this._normalizeEtag(etag);
      return normalized ? { 'If-None-Match': normalized } : {};
    };


    //Request data for the last-passings div
    AjaxViewer.prototype.updateLastPassings = function () {
      if (this.Time4oServer)
        return Promise.resolve(null);
      return this.pollStream("passings", this.updateInterval, signal =>
        this.getResultsSource().getLastPassings({
          signal, cursor: this.EmmaServer ? null : this.lastPassingsCursor,
          intervalMs: this.streams.passings?.interval ?? this.updateInterval
        }), (result, retryRender) => this.handleUpdateLastPassings(result, retryRender), this.EmmaServer ? 10000 : 0);
    };


    //Handle response for updating the last passings
    AjaxViewer.prototype.handleUpdateLastPassings = function (result, retryRender = false) {
      if (!result.changed && this.lastPassingsInitialized &&
        (result.delivery === "delta" || !retryRender)) {
        if (this.passingsQueue.length && !this.isAnimatingPassings)
          this._processPassingsQueue();
        return;
      }
      if (result.delivery === "snapshot") {
        const container = $("#" + this.lastPassingsDiv);
        container.html("<div class='passings-inner'></div>");
        const inner = container.find(".passings-inner")[0];
        result.data.passings.slice(0, 3).forEach(passing =>
          inner.insertAdjacentHTML("beforeend", this._buildPassingLineHtml(passing)));
        this.lastPassingsCursor = result.cursor;
        this.lastPassingsInitialized = true;
      } else {
        this.passingsQueue.push(...result.data.passings);
        this.lastPassingsCursor = result.cursor;
        if (!this.isAnimatingPassings)
          this._processPassingsQueue();
      }
    };


    AjaxViewer.prototype._buildPassingLineHtml = function (value) {
      var status = value["status"];
      var runnerName = value.runnerName;
      var passtime = value.passtime;
      var time = value.time;
      if (runnerName.length > this.maxNameLength)
        runnerName = this.nameShort(runnerName);
      var code = value["control"];
      var place = value["place"];
      var cl = value["class"];
      if (cl && cl.length > 0)
        cl = cl.replace("'", "\\'");
      var bibStr = "";
      if (this.speakerView) {
        var bib = value["bib"];
        var bibFormat = bib < 0 ? ((-bib / 100 | 0) + "-" + (-bib % 100)) : bib;
        bibStr = " (<a href=\"javascript:LiveResults.Instance.searchBib(" + bib + ")\">" + bibFormat + "</a>) ";
      }
      var placeStr = (code > 0 && place > 0 && status == 0 ? " (" + place + ")" : ""); return "<div class='passing-line'>" + passtime + ": " + bibStr + runnerName
        + " (<a href=\"javascript:LiveResults.Instance.chooseClass('" + cl + "')\">" + value["class"] + "</a>) "
        + (code == 1000 && status > 0 && status < 7 ? this.resources["_NEWSTATUS"] :
          (code == 1000 ? this.resources["_LASTPASSFINISHED"] : this.resources["_LASTPASSPASSED"] + " " + value["controlName"])
          + " " + (status == 13 ? this.resources["_LASTPASSWITHSTATUS"] : this.resources["_LASTPASSWITHTIME"])) + " "
        + time + placeStr + "</div>";
    };

    AjaxViewer.prototype._processPassingsQueue = function () {
      var _this = this;
      if (_this.passingsQueue.length === 0) {
        _this.isAnimatingPassings = false;
        return;
      }
      // Speed up animation to drain the backlog: normal <4 items, faster <10, fast >=10
      var qLen = _this.passingsQueue.length;
      var animMs = qLen >= 10 ? 80 : qLen >= 4 ? 150 : 400;
      var totalMs = animMs + 100;
      var passing = _this.passingsQueue[0];
      var inner = document.querySelector("#" + _this.lastPassingsDiv + " .passings-inner");
      if (!inner) {
        // Ensure the inner wrapper exists if the container was empty on first delta
        var container = document.getElementById(_this.lastPassingsDiv);
        container.innerHTML = "<div class='passings-inner'></div>";
        inner = container.querySelector(".passings-inner");
      }
      // Place new item above the viewport, then transition it into view
      inner.style.transition = "none";
      inner.style.transform = "translateY(-1.4em)";
      inner.insertAdjacentHTML("afterbegin", _this._buildPassingLineHtml(passing));
      _this.passingsQueue.shift();
      _this.isAnimatingPassings = true;
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          inner.style.transition = "transform " + (animMs / 1000).toFixed(2) + "s ease";
          inner.style.transform = "translateY(0)";
        });
      });
      setTimeout(function () {
        // Drop any lines beyond the 3 visible slots
        var lines = inner.querySelectorAll(".passing-line");
        for (var i = 3; i < lines.length; i++)
          inner.removeChild(lines[i]);
        inner.style.transition = "none";
        inner.style.transform = "";
        _this.isAnimatingPassings = false;
        _this._processPassingsQueue();
      }, totalMs);
    };


    // Filter rows in table
    AjaxViewer.prototype.filterTable = function () {
      var table = this.currentTable;
      table.search($('#' + this.filterDiv)[0].value).draw();
    };


    // Insert bib and search (speaker view)
    AjaxViewer.prototype.searchBib = function (bib) {
      $('#searchBib').val(bib);
      this.searchRunner();
    }


    // Search runner in speaker view
    AjaxViewer.prototype.searchRunner = function () {
      var searchText = $('#searchBib')[0].value;
      var bib = searchText.match(/\d+/g);
      var ind = -1;
      var runnerText = "Ukjent startnummer";
      if (bib != null) {
        var ind = this.runnerList.runners.findIndex(x => Math.abs(x.bib) == bib);
        if (ind > -1) {
          var name = this.nameShort(this.runnerList.runners[ind].name);
          var club = this.clubShort(this.runnerList.runners[ind].club);
          var className = this.classShort(this.runnerList.runners[ind].class);
          var start = this.runnerList.runners[ind].start;
          if (this.Time4oServer)
            start = this.formatTime(start, 0, false, true, false, true);
          runnerText = "(" + bib + ") " + name + ", " + club + ", " + className + ", " + start;
          this.highlightID = this.runnerList.runners[ind].dbid;
          if (this.curClassName == this.runnerList.runners[ind].class) {
            var tableData = this.currentTable.data().toArray();
            this.setHighlight(tableData, this.highlightID);
            this.currentTable.clear();
            this.currentTable.rows.add(tableData).draw();
          }
          else
            this.chooseClass(this.runnerList.runners[ind].class);
        }
      }
      $('#searchRunner').html(runnerText);
      if (ind == -1 && this.highlightID != null) {
        this.highlightID = -1;
        var tableData = this.currentTable.data().toArray();
        this.setHighlight(tableData, this.highlightID);
        this.currentTable.clear();
        this.currentTable.rows.add(tableData).draw();
      }
    };


    // Popup window for requesting RaceSplitter file
    AjaxViewer.prototype.raceSplitterDialog = function () {
      var error = true;
      var interval = prompt("Start generering av RaceSplitter fil. Legg inn startintervall i sekunder:", 15);
      if (interval != null) {
        interval = interval.substring(0, 250); // limit number of characters
        if (interval.match(/\d+/g) != null);
        {
          interval = interval * 100;
          var firstStart = prompt("Legg inn første start (format HH:MM:SS)", "11:00:00");
          var a = firstStart.split(':'); // split it at the colons
          if (a.length == 3) {
            var firstStartcs = 100 * ((+a[0]) * 3600 + (+a[1]) * 60 + (+a[2]));
            if (firstStartcs >= 0) {
              error = false;
              $.ajax({
                url: this.apiURL + "?method=getracesplitter",
                data: "&comp=" + this.competitionId + "&firststart=" + firstStartcs + "&interval=" + interval,
                dataType: "html",
                success: function (data) {
                  try {
                    var blob = new Blob([data], { type: "text/plain;charset=utf-8" });
                    saveAs(blob, "RaceSplitter.csv")
                  }
                  catch { }
                }
              });
            }
          }
        };
      };
      if (error)
        window.alert("Feil input!");
    };


    // Check for updates in class
    AjaxViewer.prototype.checkForChanges = function () {
      if (this.resultView)
        return this.loadResultView();
      var _this = this;
      const generation = this.resultGeneration;
      if (this.inactiveTimer > this.inactiveTimeout) {
        alert('For lenge inaktiv. Trykk OK for å oppdatere.')
        this.inactiveTimer = 0;
      }
      if (this.updateAutomatically) {
        if (this.currentTable != null) {
          var preTime = new Date().getTime();
          var reqData = "comp=" + this.competitionId + "&method=getclasseslastchanged&last_hash=" + this.lastClassHash;
          $.ajax({
            url: this.apiURL,
            headers: "",
            data: reqData,
            dataType: "json",
            success: function (data, status, resp) {
              if (generation !== _this.resultGeneration)
                return;
              var expTime = false;
              try {
                var postTime = new Date().getTime();
                var varTime = Math.max(1000, postTime - preTime); // Uncertainty in server time. Add 1000 to account for seconds resultion
                var reqTime = resp.getResponseHeader("date");
                if (reqTime) {
                  var newTimeDiff = postTime - (new Date(reqTime).getTime() + 500);
                  if (Math.abs(newTimeDiff - _this.serverTimeDiff) > varTime)
                    _this.serverTimeDiff = 0.9 * _this.serverTimeDiff + 0.1 * newTimeDiff;
                }
                expTime = new Date(resp.getResponseHeader("expires")).getTime();
              }
              catch { }
              _this.handleUpdateChanges(data, expTime);
            },
            error: function () {
              if (generation === _this.resultGeneration)
                _this.resUpdateTimeout = setTimeout(function () { _this.checkForChanges(); }, _this.updateInterval);
            }
          });
        }
      }
    };


    //handle response from class-change-update
    AjaxViewer.prototype.handleUpdateChanges = function (data, expTime) {
      if (this.curClassName == null)
        return;
      var _this = this;
      try {
        if (data.rt > 0)
          this.updateInterval = data.rt * 1000;
        $('#updateinterval').html(this.updateInterval / 1000);
        if (expTime) {
          var lastUpdate = new Date();
          lastUpdate.setTime(expTime - this.updateInterval + 1000);
          $('#lastupdate').html(new Date(lastUpdate).toLocaleTimeString());
        }
        if (data.active && !$('#liveIndicator').find('span').hasClass('liveClient'))
          $('#liveIndicator').html('<span class="liveClient" id="liveIndicator">◉</span>');
        if (!data.active && !$('#liveIndicator').find('span').hasClass('notLiveClient'))
          $('#liveIndicator').html('<span class="notLiveClient" id="liveIndicator">◉</span>');
        if (data.status == "OK") {
          var index = -1;
          if (Array.isArray(data.lastchanged)) {
            index = data.lastchanged.findIndex(function (item) {
              return item.class === _this.curClassName;
            });
          }
          if (!this.EmmaServer)
            this.lastClassHash = data.hash;
          if (index >= 0 && data.lastchanged[index].lastchanged > this.lastchanged) {
            this.checkForClassUpdate();
            return;
          }
        }
      }
      catch { }
      if (this.isCompToday())
        this.resUpdateTimeout = setTimeout(function () { _this.checkForChanges(); }, this.updateInterval);
    };


    //Check for updating of class results 
    AjaxViewer.prototype.checkForClassUpdate = function () {
      if (this.resultView)
        return this.loadResultView();
      if (!this.updateAutomatically)
        return;
      var _this = this;
      const generation = this.resultGeneration;
      if (this.inactiveTimer > this.inactiveTimeout) {
        alert('For lenge inaktiv. Trykk OK for å oppdatere.')
        this.inactiveTimer = 0;
      }

      if (this.currentTable != null) {
        var preTime = new Date().getTime();
        var URLextra, headers;
        if (this.Time4oServer) {
          URLextra = "race/" + this.competitionId + "/entry?raceClassId=" +
            this.activeClasses?.find(c => c.className === this.curClassName).id;
          headers = this.lastClassHash ? { 'If-None-Match': this.lastClassHash } : {};
        }
        else if (this.EmmaServer) {
          URLextra = this.competitionId + "/classresults?class=" + encodeURIComponent(this.curClassName);
          headers = this._ifNoneMatchHeader(this.lastClassHash);
        }
        else {
          URLextra = "?comp=" + this.competitionId + "&method=getclassresults&unformattedTimes=true&class="
            + encodeURIComponent(this.curClassName) + "&nosplits=" + this.noSplits +
            "&last_hash=" + this.lastClassHash + (this.isMultiDayEvent ? "&includetotal=true" : "")
          headers = {};
        }
        $.ajax({
          url: this.apiURL + URLextra,
          headers: headers,
          dataType: "json",
          success: function (data, status, resp) {
            if (generation !== _this.resultGeneration)
              return;
            var expTime = false;
            try {
              var postTime = new Date().getTime();
              var varTime = Math.max(1000, postTime - preTime); // Uncertainty in server time. Add 1000 to account for seconds resultion
              var reqTime = resp.getResponseHeader("date");
              if (reqTime) {
                var newTimeDiff = postTime - (new Date(reqTime).getTime() + 500);
                if (!_this.Time4oServer && Math.abs(newTimeDiff - _this.serverTimeDiff) > varTime)
                  _this.serverTimeDiff = 0.9 * _this.serverTimeDiff + 0.1 * newTimeDiff;
              }
              if (_this.Time4oServer) {
                expTime = new Date(resp.getResponseHeader("date")).getTime() + _this.updateInterval;
                data = data || {};
                if (resp.status == 200) {
                  _this.lastClassHash = resp.getResponseHeader("etag").slice(1, -1);
                  data.status = "OK";
                  data.type = "classresults";
                }
                else if (resp.status == 304) {
                  data.status = "NOT MODIFIED";
                };
                data.lastchanged = false;
                data.rt = _this.updateInterval / 1000;
              }
              else if (_this.EmmaServer) {
                expTime = new Date(resp.getResponseHeader("date")).getTime() + _this.updateInterval;
                data = data || {};
                if (resp.status == 200) {
                  var etag = _this._extractEtag(resp);
                  if (etag)
                    _this.lastClassHash = etag;
                  data.status = "OK";
                  if (data.splitcontrols == undefined && data.splitControls != undefined)
                    data.splitcontrols = data.splitControls;
                }
                else if (resp.status == 304) {
                  data.status = "NOT MODIFIED";
                }
                data.lastchanged = false;
                data.rt = _this.updateInterval / 1000;
              }
              else
                expTime = new Date(resp.getResponseHeader("expires")).getTime();
            }

            catch { }
            _this.handleUpdateClassResults(data, expTime);
          },
          error: function () {
            if (generation === _this.resultGeneration)
              _this.resUpdateTimeout = setTimeout(function () { _this.checkForClassUpdate(); }, _this.updateInterval);
          }
        });
      }
    };


    //handle response from class-results-update
    AjaxViewer.prototype.handleUpdateClassResults = function (newData, expTime) {
      var _this = this;
      if (this.curClassName == null)
        return;
      try {
        if (!this.resultView && newData.rt > 0)
          this.updateInterval = newData.rt * 1000;
        $('#updateinterval').html(this.updateInterval / 1000);
        if (expTime) {
          var lastUpdate = new Date();
          lastUpdate.setTime(expTime - this.updateInterval + 1000);
          $('#lastupdate').html(new Date(lastUpdate).toLocaleTimeString());
        }
        if (this.EmmaServer || this.Time4oServer)
          $('#liveIndicator').html('');
        else {
          if (newData.active && !$('#liveIndicator').find('span').hasClass('liveClient'))
            $('#liveIndicator').html('<span class="liveClient" id="liveIndicator">◉</span>');
          if (!newData.active && !$('#liveIndicator').find('span').hasClass('notLiveClient'))
            $('#liveIndicator').html('<span class="notLiveClient" id="liveIndicator">◉</span>');
        }
        var table = this.currentTable;
        if (newData.status == "OK") {
          if (this.Time4oServer && !this.resultView) {
            const classInfo = this.activeClasses?.find(c => c.className === this.curClassName) ?? null;
            if (classInfo == null)
              return;
            newData = this.Time4oResultsToLiveres(newData, classInfo);
            if (newData.updatedSplits.some(v => v))
              this.updateSplitPlaces(newData, newData.updatedSplits);
            newData.className = this.curClassName;
            newData.splitcontrols = classInfo.splitcontrols;
          }
          clearTimeout(this.updatePredictedTimeTimer);
          if (this.animating) // Wait until animation is completed
          {
            const generation = this.resultGeneration;
            setTimeout(function () {
              if (generation === _this.resultGeneration)
                _this.handleUpdateClassResults(newData, expTime);
            }, 100);
            return;
          }
          if (table != null && newData.results != null && newData.results.length > 0) {
            if (newData.infotext)
              $('#divInfoText').html(newData.infotext);
            var oldResults = $.extend(true, [], table.data().toArray());
            var scrollBody = $(table.table().container()).find('.dt-scroll-body');
            var posLeft = scrollBody.scrollLeft();
            var posTop = scrollBody.scrollTop();
            var scrollX = window.scrollX;
            var scrollY = window.scrollY;
            var oldColumnVisibility = table.columns().visible().toArray();
            var oldClassSplitStatus = this.curClassSplitsStatus;

            this.curClassNumberOfRunners = newData.results.length;
            $('#numberOfRunners').html(this.curClassNumberOfRunners);
            this.updateClassRunnerCount(newData.results);
            this.checkRadioControls(newData);
            this.updateClassSplitsBest(newData);
            this.updateResultVirtualPosition(newData.results);
            this.predData = $.extend(true, [], newData.results);
            this.setHighlight(newData.results, this.highlightID);
            this.updateQualLimMarks(newData.results, this.qualLim);

            table.clear();
            table.rows.add(newData.results).draw();

            // Restore the visibility state after reloading data
            oldColumnVisibility.forEach((isVisible, index) => {
              table.column(index).visible(isVisible);
            });

            // Hide columns if split is BAD
            if (this.curClassSplits != null && this.curClassSplits.length > 0) {
              var offset = 3 + (this.curClassHasBibs ? 1 : 0) + ((this.curClassIsUnranked || (this.compactView && !this.curClassLapTimes)) ? 1 : 0);
              for (var sp = 0; sp < this.curClassNumSplits; sp++) {
                colNum = offset + 2 * sp;
                if (this.curClassSplitsStatus[sp] == 0) // Hide column if split is or has become BAD
                  table.column(colNum).visible(false);
                else if (oldClassSplitStatus[sp] == 0) // Show column if split has become OK
                  table.column(colNum).visible(true);
                // Else keep the column as it is
              }
            }

            this.updatePredictedTimes(true); // Insert times only
            scrollBody.scrollLeft(posLeft);
            scrollBody.scrollTop(posTop);
            window.scrollTo(scrollX, scrollY);
            var newResults = table.data().toArray();
            this.animateTable(oldResults, newResults, this.animTime);

            if (!newData.lastchanged && !this.Time4oServer && !this.EmmaServer)
              this.lastClassHash = newData.hash;

            const generation = this.resultGeneration;
            setTimeout(function () {
              if (generation === _this.resultGeneration)
                _this.startPredictedTimeTimer();
            }, this.animTime + 200);
          }
        }
      }
      catch (error) {
        if (this.resultView)
          throw error;
      }
      if (!this.resultView && this.isCompToday()) {
        if (newData?.lastchanged) {
          this.lastchanged = newData.lastchanged;
          this.resUpdateTimeout = setTimeout(function () { _this.checkForChanges(); }, this.updateInterval);
        }
        else
          this.resUpdateTimeout = setTimeout(function () { _this.checkForClassUpdate(); }, this.updateInterval);
      }
    };


    //Check for update in clubresults
    AjaxViewer.prototype.checkForClubUpdate = function () {
      if (this.resultView)
        return this.loadResultView();
      var _this = this;
      const generation = this.resultGeneration;
      if (this.inactiveTimer >= this.inactiveTimeout) {
        alert('For lenge inaktiv. Trykk OK for å oppdatere.')
        this.inactiveTimer = 0;
      }
      if (!this.updateAutomatically || this.currentTable == null)
        return;

      var URLextra, headers;
      if (this.Time4oServer) {
        URLextra = "race/" + this.competitionId + "/entry?organisationId=" + this.curClubName;
        headers = this.lastClubHash ? { 'If-None-Match': this.lastClubHash } : {};
      }
      else if (this.EmmaServer) {
        URLextra = this.competitionId + "/clubresults?club=" + encodeURIComponent(this.curClubName);
        headers = this._ifNoneMatchHeader(this.lastClubHash);
      }
      else {
        URLextra = "?comp=" + this.competitionId + "&method=getclubresults&unformattedTimes=true&club="
          + encodeURIComponent(this.curClubName) + "&last_hash=" + this.lastClubHash
          + (this.isMultiDayEvent ? "&includetotal=true" : "");
        headers = {};
      }

      $.ajax({
        url: this.apiURL + URLextra,
        headers: headers,
        dataTable: "json",
        success: function (data, status, resp) {
          if (generation !== _this.resultGeneration)
            return;
          var expTime = new Date();
          if (_this.Time4oServer) {
            expTime.setTime(new Date(resp.getResponseHeader("date")).getTime() + _this.clubUpdateInterval);
            data = data || {};
            if (resp.status == 200) {
              _this.lastClubHash = resp.getResponseHeader("etag").slice(1, -1);
              data.status = "OK";
            }
            else if (resp.status == 304) {
              data.status = "NOT MODIFIED";
            };
            data.lastchanged = false;
            data.rt = _this.clubUpdateInterval / 1000;
          }
          else if (_this.EmmaServer) {
            expTime.setTime(new Date(resp.getResponseHeader("date")).getTime() + _this.clubUpdateInterval);
            data = data || {};
            if (resp.status == 200) {
              var etag = _this._extractEtag(resp);
              if (etag)
                _this.lastClubHash = etag;
              data.status = "OK";
            }
            else if (resp.status == 304) {
              data.status = "NOT MODIFIED";
            }
            data.lastchanged = false;
            data.rt = _this.clubUpdateInterval / 1000;
          }
          else
            expTime.setTime(new Date(resp.getResponseHeader("expires")).getTime());
          _this.handleUpdateClubResults(data, expTime);
        },
        error: function () {
          if (generation === _this.resultGeneration)
            _this.resUpdateTimeout = setTimeout(function () { _this.checkForClubUpdate(); }, _this.clubUpdateInterval);
        }
      });
    };


    //handle the response on club-results update
    AjaxViewer.prototype.handleUpdateClubResults = function (data, expTime) {
      var _this = this;
      if (this.curClubName == null)
        return;
      if (!this.resultView && data.rt > 0)
        this.clubUpdateInterval = data.rt * 1000;
      $('#updateinterval').html(this.clubUpdateInterval / 1000);
      if (expTime) {
        var lastUpdate = new Date();
        lastUpdate.setTime(expTime - this.clubUpdateInterval + 1000);
        $('#lastupdate').html(new Date(lastUpdate).toLocaleTimeString());
      }
      var table = this.currentTable;
      if (data.status == "OK" && this.currentTable != null) {
        if (this.Time4oServer && !this.resultView)
          data = this.Time4oClubResultsToLiveres(data, this.activeClasses);
        clearTimeout(this.updatePredictedTimeTimer);
        var numberOfRunners = data.results.length;
        $('#numberOfRunners').html(numberOfRunners);
        var oldColumnVisibility = table.columns().visible().toArray();
        var clubScrollBody = $(table.table().container()).find('.dt-scroll-body');
        var posLeft = clubScrollBody.scrollLeft();
        var posTop = clubScrollBody.scrollTop();
        var scrollX = window.scrollX;
        var scrollY = window.scrollY;

        data.results = Array.isArray(data.results)
          ? data.results.filter(item => item != null) // removes null and undefined
          : [];
        if (data && data.results) {
          $.each(data.results, function (idx, res) {
            res.placeSortable = res.place;
            if (res.place == "-")
              res.placeSortable = 999999;
            if (res.place == "")
              res.placeSortable = 9999;
            if (res.place == "F")
              res.placeSortable = 0;
          });
        }
        var oldData = $.extend(true, [], this.currentTable.data().toArray());
        table.clear();
        table.rows.add(data.results).draw();
        // Restore the visibility state after reloading data
        oldColumnVisibility.forEach((isVisible, index) => {
          table.column(index).visible(isVisible);
        });
        this.updateClubOrder(); // Update position in table
        this.updateClubTimes(false); // Insert times and highlights only
        clubScrollBody.scrollLeft(posLeft);
        clubScrollBody.scrollTop(posTop);
        window.scrollTo(scrollX, scrollY);
        this.animateTable(oldData, data.results, this.animTime, false, true);
        if (!this.Time4oServer && !this.EmmaServer)
          this.lastClubHash = data.hash;
      }
      if (!this.resultView && this.isCompToday()) {
        this.resUpdateTimeout = setTimeout(function () { _this.checkForClubUpdate(); }, this.clubUpdateInterval);
      }
    };


    AjaxViewer.prototype.updateClubOrder = function () {
      const table = this.currentTable;
      table.rows({ order: 'applied' }).every(function (rowIdx, tableLoop, rowLoop) {
        rowData = this.data();
        rowData.virtual_position = rowLoop;
      });
    }

    AjaxViewer.prototype.getSprintStage = function (className) {
      const sprintClass = (className || "").toUpperCase();
      if (/\|\s*PROLOG/.test(sprintClass))
        return 0;
      if (/(\|\s*KVART\b|\bKV\s*\d+)/.test(sprintClass))
        return 1;
      if (/(\|\s*SEMI\b|\bSE\s*\d+)/.test(sprintClass))
        return 2;
      if (/\s*FINALE\b|F\s*\d+/.test(sprintClass))
        return 3;
      return -1;
    };

    AjaxViewer.prototype.stopResultView = function () {
      this.resultGeneration++;
      this.pendingNavigation = null;
      clearTimeout(this.resUpdateTimeout);
      this.resUpdateTimeout = null;
      this.resultController?.abort();
      this.resultController = null;
    };

    AjaxViewer.prototype.scheduleResultView = function (generation, delay, callback) {
      const wait = Math.min(delay, 2147483647);
      this.resUpdateTimeout = setTimeout(() => {
        this.resUpdateTimeout = null;
        if (generation !== this.resultGeneration)
          return;
        if (delay > wait)
          this.scheduleResultView(generation, delay - wait, callback);
        else
          callback();
      }, wait);
    };

    AjaxViewer.prototype.waitForResultClasses = async function (callback) {
      const generation = this.resultGeneration;
      const controller = new AbortController();
      this.resultController = controller;
      try {
        if (this.classListRequest)
          await this.classListRequest;
        if (generation !== this.resultGeneration || controller.signal.aborted)
          return;
        if (!this.activeClasses) {
          const result = await this.getResultsSource().getClasses({ signal: controller.signal });
          if (generation !== this.resultGeneration || controller.signal.aborted)
            return;
          this.activeClasses = result.data.classes;
        }
        this.resultController = null;
        return callback();
      } catch (error) {
        if (generation === this.resultGeneration && !controller.signal.aborted) {
          this.resultController = null;
          this.resultError = error;
          console.error("Failed to load competition classes:", error);
          $('#' + this.resultsHeaderDiv).text(this.resourceText("_RESULTSLOADFAILED", "Failed to load results"));
        }
      }
    };

    AjaxViewer.prototype.resourceText = function (key, fallback) {
      const value = this.resources?.[key];
      return typeof value === "string" && value ? value : fallback;
    };

    AjaxViewer.prototype.showResultMetadata = function (result, view) {
      const interval = view.kind === "class" ? this.updateInterval : this.clubUpdateInterval;
      $('#updateinterval').html(interval / 1000).removeAttr('title');
      if (result.meta.receivedAt != null)
        $('#lastupdate').html(new Date(result.meta.receivedAt).toLocaleTimeString());
      if (view.kind === "class" && !this.Time4oServer && !this.EmmaServer && result.data.active !== undefined) {
        const indicator = result.data.active ? 'liveClient' : 'notLiveClient';
        $('#liveIndicator').html('<span class="' + indicator + '" id="liveIndicator">◉</span>');
      }
    };

    AjaxViewer.prototype.loadResultView = async function (initial = false) {
      const view = this.resultView;
      if (!view || this.resultController || (!initial && !this.updateAutomatically))
        return;
      const generation = this.resultGeneration;
      const controller = new AbortController();
      this.resultController = controller;
      clearTimeout(this.resUpdateTimeout);
      this.resUpdateTimeout = null;
      let retryAfter = 0;
      const current = () => generation === this.resultGeneration && !controller.signal.aborted;
      try {
        if (!initial && this.inactiveTimer > this.inactiveTimeout) {
          alert('For lenge inaktiv. Trykk OK for å oppdatere.');
          this.inactiveTimer = 0;
        }
        const source = this.getResultsSource();
        if (this.Time4oServer && !this.activeClasses) {
          const pending = this.classListRequest;
          if (pending)
            await pending;
          if (!current())
            return;
          if (!this.activeClasses) {
            const classes = await source.getClasses({ signal: controller.signal });
            if (!current())
              return;
            this.activeClasses = classes.data.classes;
          }
        }
        const interval = view.kind === "class" ? this.updateInterval : this.clubUpdateInterval;
        let id = view.id;
        if (this.Time4oServer && view.kind === "class") {
          const info = this.activeClasses.find(item => item.className === id);
          if (!info)
            throw new Error("Time4o class metadata is unavailable for " + id);
          id = info.id;
        }
        const options = { classes: this.activeClasses, timeZone: this.timeZone,
          includeTotal: this.isMultiDayEvent, noSplits: this.noSplits,
          signal: controller.signal, intervalMs: interval };
        const requestStarted = Date.now();
        const result = view.kind === "class" ?
          await source.getClassResults({ ...options, classId: id }) :
          await source.getClubResults({ ...options, clubId: id });
        if (!current())
          return;
        if (view.kind === "class")
          this.updateInterval = result.meta.pollAfterMs;
        else
          this.clubUpdateInterval = result.meta.pollAfterMs;
        if (result.meta.serverDate != null && result.meta.receivedAt != null) {
          // Preserve the legacy clock correction: a full correction on the first load of a view
          // (all providers) and smoothed corrections on later LiveRes/Emma updates.
          const uncertainty = Math.max(1000, result.meta.receivedAt - requestStarted);
          const timeDiff = result.meta.receivedAt - (result.meta.serverDate + 500);
          if (!this.resultRendered) {
            if (Math.abs(timeDiff - this.serverTimeDiff) > 1.5 * uncertainty)
              this.serverTimeDiff = timeDiff;
          } else if (!this.Time4oServer && Math.abs(timeDiff - this.serverTimeDiff) > uncertainty)
            this.serverTimeDiff = 0.9 * this.serverTimeDiff + 0.1 * timeDiff;
        }
        if (result.changed || !this.resultRendered || this.resultNeedsRender) {
          while (this.animating && current()) {
            await new Promise(resolve => {
              const finish = () => {
                clearTimeout(this.resUpdateTimeout);
                this.resUpdateTimeout = null;
                controller.signal.removeEventListener("abort", finish);
                resolve();
              };
              this.resUpdateTimeout = setTimeout(finish, 100);
              controller.signal.addEventListener("abort", finish, { once: true });
            });
          }
          if (!current())
            return;
          const data = result.data;
          if (view.kind === "class") {
            data.className = data.className || view.id;
            if (data.updatedSplits?.some(value => value))
              this.updateSplitPlaces(data, data.updatedSplits);
          }
          const first = data.results[0] || {};
          const structure = JSON.stringify(view.kind === "class" ?
            [data.className, data.splitcontrols, !!data.results.length, first.bib != null && first.bib != 0,
              first.class != null, data.results.some(row => row.status == 13), data.distance, data.infotext] :
            [data.numSplits || 0, data.results.some(row => row?.pace > 0), data.clubName]);
          const rebuild = !this.resultRendered || structure !== this.resultStructure;
          this.resultNeedsRender = true;
          if (rebuild) {
            const oldTable = this.currentTable;
            let order, visibility, names, left, top;
            if (oldTable) {
              order = oldTable.order();
              visibility = oldTable.columns().visible().toArray();
              names = oldTable.settings()[0].aoColumns.map(column => column.sName);
              const scroll = $(oldTable.table().container()).find('.dt-scroll-body');
              left = scroll.scrollLeft();
              top = scroll.scrollTop();
              oldTable.destroy();
              this.currentTable = null;
            }
            else if (view.kind === "class" && this.resultRendered && data.results.length)
              $('#' + this.resultsDiv).html('');
            if (view.kind === "class")
              this.updateClassResults(data, false);
            else
              this.updateClubResults(data, false);
            if (oldTable && this.currentTable) {
              const table = this.currentTable;
              const newNames = table.settings()[0].aoColumns.map(column => column.sName);
              newNames.forEach((name, index) => {
                const oldIndex = name ? names.indexOf(name) : -1;
                if (oldIndex >= 0)
                  table.column(index).visible(visibility[oldIndex]);
              });
              const validOrder = order.map(item => [names[item[0]] ? newNames.indexOf(names[item[0]]) : -1, item[1]])
                .filter(item => item[0] >= 0);
              if (validOrder.length)
                table.order(validOrder).draw();
              const scroll = $(table.table().container()).find('.dt-scroll-body');
              scroll.scrollLeft(left);
              scroll.scrollTop(top);
            }
          } else if (view.kind === "class")
            this.handleUpdateClassResults(data, false);
          else
            this.handleUpdateClubResults(data, false);
          this.resultStructure = structure;
          this.resultRendered = true;
          this.resultNeedsRender = false;
        }
        this.showResultMetadata(result, view);
        this.resultFailures = 0;
        this.resultError = null;
      } catch (error) {
        if (!current())
          return;
        this.resultError = error;
        this.resultFailures++;
        retryAfter = error.retryAfterMs ?? 0;
        console.error("Failed to load " + view.kind + " results:", error);
        $('#updateinterval').text(this.resourceText("_UPDATEERROR", "Error"))
          .attr('title', this.resourceText("_RESULTSUPDATEFAILED", "Failed to update results"));
        if (!this.resultRendered)
          $('#' + this.resultsHeaderDiv).text(this.resourceText("_RESULTSLOADFAILED", "Failed to load results"));
      } finally {
        if (current()) {
          this.resultController = null;
          const interval = view.kind === "class" ? this.updateInterval : this.clubUpdateInterval;
          if (this.updateAutomatically && this.isCompToday() && interval > 0) {
            const delay = Math.min(interval * 2 ** Math.max(0, this.resultFailures - 1), Math.max(interval, 60000));
            this.scheduleResultView(generation, Math.max(delay, retryAfter), () => this.loadResultView());
          }
        }
      }
    };

    AjaxViewer.prototype.chooseClass = function (className) {
      if (className.length == 0)
        return;
      var _this = this;
      this.stopResultView();
      this.resultView = null;
      if (this.animating) {
        this.curClassName = className;
        this.curClubName = this.curSplitView = this.curRelayView = null;
        if (!this.isSingleClass)
          window.location.hash = className;
        this.pendingNavigation = () => this.chooseClass(className);
        this.scheduleResultView(this.resultGeneration, 100, this.pendingNavigation);
        return;
      }
      this.resultRendered = false;
      this.resultNeedsRender = false;
      this.resultStructure = null;
      this.resultFailures = 0;
      clearTimeout(this.updatePredictedTimeTimer);
      this.inactiveTimer = 0;
      if (this.currentTable != null && DataTable.isDataTable('#' + this.resultsDiv)) {
        try {
          this.currentTable.destroy();
        }
        catch { }
      }
      this.currentTable = null;

      // Remove dropdown class list
      $('#classColumnContent').removeClass('open').addClass('closed');
      $('#divResults').html('');
      $('#divLivelox').html('');
      this.curClassName = className;
      this.curClubName = null;
      this.curSplitView = null;
      this.curRelayView = null;
      $('#classRunnerCount').html('');
      $('#resultsHeader').html(this.resources["_LOADINGRESULTS"]);
      $('#openInNewWindowBtn').show();

      if (this.LiveloxID > 0 && !/startlist|plainresults|course::/.test(className)) {
        let LiveloxLink = 'https://www.livelox.com/Viewer?eventId=' + this.LiveloxID + '&className=' + encodeURIComponent(className);
        $('#divLivelox').html('<a href="' + LiveloxLink + '">Livelox <img src="images/livelox32x32.png" style="height:1em;"></a>');
      }

      if (!/^(?:startlist|plainresults|course::)/.test(className)) {
        this.resultView = { kind: "class", id: className };
        this.lastchanged = 0;
        if (!this.isSingleClass)
          window.location.hash = className;
        return this.loadResultView(true);
      }
      if (this.Time4oServer && !this.activeClasses) {
        this.pendingNavigation = () => this.chooseClass(className);
        return this.waitForResultClasses(this.pendingNavigation);
      }

      const generation = this.resultGeneration;
      var preTime = new Date().getTime();
      var URLextra = "";

      if (this.EmmaServer) {
        URLextra = this.competitionId + "/classresults?class=" + encodeURIComponent(className);
      }
      else if (!this.Time4oServer) {
        var callStr = "";
        if (className == "plainresults")
          callStr = "&method=getplainresults&unformattedTimes=true";
        else if (className == "plainresultstotal")
          callStr = "&method=getplainresults&unformattedTimes=true&includetotal=true";
        else if (className.includes("plainresultsclass_"))
          callStr = "&method=getplainresults&unformattedTimes=true&classmask=" + className.replace("plainresultsclass_", "");
        else if (className == "startlist")
          callStr = "&method=getstartlist";
        else { // Normal class
          var includeTotal = (this.isMultiDayEvent && className.indexOf("course::") != 0);
          callStr = "&method=getclassresults&unformattedTimes=true&class=" + encodeURIComponent(className)
            + "&nosplits=" + this.noSplits + (includeTotal ? "&includetotal=true" : "");
        }
        URLextra = "?comp=" + this.competitionId + callStr;
      }
      else {
        URLextra = "race/" + this.competitionId + "/entry";
        if (!/startlist|plainresults/.test(className))
          URLextra += "?raceClassId=" + this.activeClasses?.find(c => c.className === this.curClassName).id;
      }
      $.ajax({
        url: this.apiURL + URLextra,
        headers: {},
        dataTable: "json",
        success: function (data, status, resp) {
          if (generation !== _this.resultGeneration)
            return;
          var expTime = false;
          try {
            var postTime = new Date().getTime();
            var varTime = Math.max(1000, postTime - preTime); // Uncertainty in server time. Add 1000 to account for seconds resultion
            var reqTime = resp.getResponseHeader("date");
            if (reqTime) {
              var newTimeDiff = postTime - (new Date(reqTime).getTime() + 500);
              if (Math.abs(newTimeDiff - _this.serverTimeDiff) > 1.5 * varTime)
                _this.serverTimeDiff = newTimeDiff;
            }
            if (_this.Time4oServer && resp.status === 200) {
              expTime = new Date(resp.getResponseHeader("date")).getTime() - _this.updateInterval;
              _this.lastClassHash = resp.getResponseHeader("etag").slice(1, -1);
              data = data || {};
              data.status = "OK";
              if (className == "startlist" || className.includes("plainresults"))
                data.type = className;
              else
                data.type = "classresults";
              data.rt = _this.updateInterval / 1000;
            }
            else if (_this.EmmaServer) {
              expTime = new Date(resp.getResponseHeader("date")).getTime() + _this.updateInterval;
              data = data || {};
              var etag = _this._extractEtag(resp);
              if (etag)
                _this.lastClassHash = etag;
              data.status = "OK";
              data.rt = _this.updateInterval / 1000;
              if (data.splitcontrols == undefined && data.splitControls != undefined)
                data.splitcontrols = data.splitControls;
            }
            else
              expTime = new Date(resp.getResponseHeader("expires")).getTime();
          }
          catch { }
          _this.updateClassResults(data, expTime);
        }
      });
      if (!this.isSingleClass)
        window.location.hash = className;
    };


    AjaxViewer.prototype.updateClassResults = function (data, expTime) {
      if (this.curClassName == null)
        return;

      if (this.EmmaServer && data != null) {
        if (data.status == undefined)
          data.status = "OK";
        if (data.rt == undefined)
          data.rt = this.updateInterval / 1000;
        if (data.splitcontrols == undefined && data.splitControls != undefined)
          data.splitcontrols = data.splitControls;
      }

      if (!this.resultView && data != null && data.rt != undefined && data.rt > 0)
        this.updateInterval = data.rt * 1000;
      if (data != null && data.lastchanged != undefined)
        this.lastchanged = data.lastchanged;

      if (expTime) {
        var lastUpdate = new Date();
        lastUpdate.setTime(expTime - this.updateInterval + 1000);
        $('#lastupdate').html(new Date(lastUpdate).toLocaleTimeString());
      }
      var _this = this;
      if (data != null && data.status == "OK") {
        this.currentTable = null;

        if (this.Time4oServer && !this.resultView) {
          if (data.type == 'startlist' || data.type.includes('plainresults')) {
            data = this.Time4oResultsToLiveres(data, this.activeClasses);
          }
          else {
            const classInfo = this.activeClasses?.find(c => c.className === this.curClassName) ?? null;
            if (classInfo == null)
              return;
            data = this.Time4oResultsToLiveres(data, classInfo);
            if (data.updatedSplits.some(v => v))
              this.updateSplitPlaces(data, data.updatedSplits);
          }
        }
        if (data.infotext)
          $('#divInfoText').html(data.infotext);
        if (data.className != null) {
          var courseResults = data.className.indexOf("course::") == 0;
          if (data.className == "plainresults") {
            $('#' + this.resultsHeaderDiv).html("<b>Alle klasser</b>");
            $('#' + this.txtResetSorting).html("");
          }
          else if (data.className == "plainresultstotal") {
            $('#' + this.resultsHeaderDiv).html("<b>Sammenlagt alle klasser</b>");
            $('#' + this.txtResetSorting).html("");
          }
          else if (data.className.includes("plainresultsclass_")) {
            $('#' + this.resultsHeaderDiv).html("<b>" + data.className.replace("plainresultsclass_", "") + "</b>");
            $('#' + this.txtResetSorting).html("");
          }
          else if (data.className == "startlist") {
            $('#' + this.resultsHeaderDiv).html("<b>Startliste</b>");
            $('#' + this.txtResetSorting).html("");
          }
          else { // Course or class results
            var headerName;
            var link = "";
            if (courseResults) {// Course results
              headerName = data.courseName;
              var courseNo = data.className.replace("course::", "");
              if (this.showEcardTimes)
                link = this.splitTimesLink("AllClasses", [courseNo]);
            }
            else {// Class results
              headerName = data.className;
              var courses = (this.Time4oServer ? [-2] : this.courses[data.className]); // Code -2 for first course in class
              if (this.showEcardTimes && courses != undefined && courses.length > 0)
                link = this.splitTimesLink(data.className, courses);
            }
            var distance = (data.distance != undefined && data.distance != "" ? "&emsp;<small>" + data.distance + " km</small>" : "");
            var nameDistance = "<b>" + headerName + "</b>" + distance;
            $('#' + this.resultsHeaderDiv).html(nameDistance);
            $("#" + this.txtResetSorting).html(link);
          }
        }

        // Plain results for several classes
        if (data.className.includes("plainresults")) {
          $('#updateinterval').html("- ");
          $('#liveIndicator').html('');
          var hasDistance = false;
          $.each(data.results, function (idx, res) {
            if (res.distance != "") {
              hasDistance = true;
              return false;
            }
          });
          var res = "";
          var isSprint = data.className.includes("plainresultsclass");
          var classNamePlain = data.className.replace("plainresultsclass_", "").replace(/[\s-]+/g, "");
          if (isSprint)
            res += "<tr>";
          var sprintStageLast = -1;
          var first = true;
          for (var i = 0; i < data.results.length; i++) {
            var className = data.results[i].className;
            if (isSprint && (!className.replace(/[\s-]+/g, "").includes(classNamePlain) ||
              /NM KO Tot(al|alt)$/.test(className)))
              continue;
            var qualLim = data.results[i].qualificationLimit ?? null;
            var classNameHeader = className;
            var distance = (data.results[i].distance != "" ? "&emsp;" + data.results[i].distance + " km" : "");
            var sprintStage = this.getSprintStage(className);
            var isSprintHeat = isSprint && sprintStage > 0;

            if (isSprint) {
              if (first)
                res += "<td style=\"vertical-align:top\"><table style=\"width:100%;\">";
              else if (sprintStage != sprintStageLast)
                res += "</table></td><td style=\"vertical-align:top\"><table style=\"width:100%;\">";
              sprintStageLast = sprintStage;
              first = false;
              var classPre = data.className.replace("plainresultsclass_", "") + " | ";
              classNameHeader = className.replace(classPre, "");
            }
            res += "<tr style=\"background-color:#E6E6E6;\"><td colspan=6><span style=\"font-weight:bold; font-size: 1.3em\">&nbsp;"
              + classNameHeader + "</span>";
            res += distance + "</td></tr>";

            if (!isSprint) {
              res += "<tr style=\"font-weight:bold\"><td align=\"right\">#</td><td>" + this.resources["_NAME"] + "</td>"
              res += "<td>" + this.resources["_CLUB"] + "</td>";
              res += "<td align=\"right\">Tid</td>";
              res += "<td align=\"right\">Diff</td>";
              if (hasDistance)
                res += "<td align=\"right\">m/km&nbsp;</td>";
              res + "</tr>";
            }

            for (var j = 0; j < data.results[i].results.length; j++) {
              var name = this.nameShort(data.results[i].results[j].name);
              var club = this.clubShort(data.results[i].results[j].club);
              var time = data.results[i].results[j].result;
              var place = data.results[i].results[j].place;
              var timeplus = data.results[i].results[j].timeplus;
              var status = data.results[i].results[j].status;
              var kmTime = data.results[i].results[j].pace;
              var start = data.results[i].results[j].start;

              res += "<tr><td align=\"right\"";
              if (qualLim != null && place > 0 && place <= qualLim)
                res += " style=\"background-color:lightgreen\"";
              res += ">" + place + "</td>";
              res += "<td>" + name + "</td>";
              if (!isSprintHeat)
                res += "<td>" + club + "</td>";
              if (isSprint) {
                res += "<td align=\"right\">"
                if (this.showTimesInSprint || !isSprintHeat) {
                  if (status == 9 || status == 10) {
                    res += "<span class=\"small plustime\">";
                    res += this.formatTime(start, 0, false, true, false, true);
                    res += "</span>";
                  }
                  else if (place == 1 || status != 0) {
                    res += this.formatTime(time, status, _this.showTenthOfSecond);
                  }
                  else {
                    res += "+" + this.formatTime(timeplus, 0, _this.showTenthOfSecond);
                  }
                }
                res += "</td>";
              }
              else {
                res += "<td align=\"right\">" + this.formatTime(time, status, _this.showTenthOfSecond) + "</td>";
                res += "<td align=\"right\"><span class=plustime>"
                if (status == 0)
                  res += "+" + this.formatTime(timeplus, status, _this.showTenthOfSecond);
                res += "</span></td>";
                if (hasDistance) {
                  res += "<td align=\"right\"><span class=plustime>";
                  if (status == 0 && kmTime > 0)
                    res += this.formatTime(kmTime, 0, _this.showTenthOfSecond);
                  res += "&nbsp;</span>";
                }
              }
              res += "</tr>";
            }
            res += "<tr style=\"height: 10px\"><td colspan=5></td></tr>";
          }
          if (isSprint)
            res += "</table></td></tr>"
          $('#' + this.resultsDiv).html(res);
          if (this.Time4oServer)
            $('#numberOfRunners').html(String(data.numResults) + "/" + String(data.numEntries));
          else
            $('#numberOfRunners').html($("#numberOfRunnersTotal").html());
        }
        // Start list 
        else if (data.className == "startlist") {
          $('#updateinterval').html("- ");
          $('#liveIndicator').html('');
          var res = "";
          for (var i = 0; i < data.results.length; i++) {
            var distance = (data.results[i].distance != "" ? "&emsp;" + data.results[i].distance + " km" : "");
            res += "<tr style=\"background-color:#E6E6E6;\"><td colspan=5><span style=\"font-weight:bold; font-size: 1.3em\">&nbsp;" + data.results[i].className + "</span>";
            res += distance + "</td></tr>";
            res += "<tr style=\"font-weight:bold\"><td align=\"right\">&#8470;</td><td>" + this.resources["_NAME"] + "</td><td>" + this.resources["_CLUB"] + "</td>";
            res += "<td align=\"right\">" + this.resources["_START"] + "</td><td align=\"right\">Brikke&nbsp;</td></tr>"
            for (var j = 0; j < data.results[i].results.length; j++) {
              var name = data.results[i].results[j].name;
              if (name.length > this.maxNameLength)
                name = this.nameShort(name);
              var club = data.results[i].results[j].club;
              if (club.length > this.maxClubLength)
                club = this.clubShort(club);

              var bibRaw = data.results[i].results[j].bib;
              var bib = "";
              if (bibRaw < 0)         // Relay
                bib = (-bibRaw / 100 | 0) + "-" + (-bibRaw % 100);
              else if (bibRaw > 0)   // Ordinary
                bib = bibRaw;

              var ecards = "";
              if (data.results[i].results[j].ecard1 > 0) {
                ecards += data.results[i].results[j].ecard1;
                if (data.results[i].results[j].ecard2 > 0)
                  ecards += " / " + data.results[i].results[j].ecard2;
              }
              else if (data.results[i].results[j].ecard2 > 0)
                ecards += data.results[i].results[j].ecard2;

              var delPre = (data.results[i].results[j].status == 1 ? "<del>" : "");
              var delPost = (data.results[i].results[j].status == 1 ? "</del>" : "");
              var startTimeStr = (data.results[i].results[j].start == 0 ? "" :
                this.formatTime(data.results[i].results[j].start, 0, false, true, true, true));
              res += "<tr><td align=\"right\">" + delPre + bib + delPost + "</td>";
              res += "<td>" + delPre + name + delPost + "</td>";
              res += "<td>" + delPre + club + delPost + "</td>";
              res += "<td align=\"right\">" + delPre + startTimeStr + delPost + "</td>";
              res += "<td align=\"right\"><span class=small>" + delPre + ecards + delPost + "</span>&nbsp;</td>";
              res += "</tr>";
            }
            res += "<tr style=\"height: 10px\"><td colspan=5></td></tr>";
          }
          $('#' + this.resultsDiv).html(res);
          var NumRunText = "";
          if (this.Time4oServer)
            NumRunText = String(data.numEntries);
          else {
            NumRunText = $("#numberOfRunnersTotal").html();
            NumRunText += "</br><a href=\"javascript:res.raceSplitterDialog();\">Lag RaceSplitter fil</a>";
          }
          $('#numberOfRunners').html(NumRunText);
        }
        else if (data.results != null && data.results.length == 0) {
          $('#' + this.resultsDiv).html('<span style="font-size: 1em;"><span class="fa-solid fa-user-slash"></span> Ingen løpere i valgt klasse</span>');
          $('#numberOfRunners').html('0');
        }
        // Normal class result view
        else if (data.results != null && data.results.length > 0) {
          $('#updateinterval').html(this.updateInterval / 1000);
          if (this.EmmaServer || this.Time4oServer)
            $('#liveIndicator').html('');
          else if (data.active)
            $('#liveIndicator').html('<span class="liveClient" id="liveIndicator">◉</span>');
          else
            $('#liveIndicator').html('<span class="notLiveClient" id="liveIndicator">◉</span>');

          var haveSplitControls = (data.splitcontrols != null) && (data.splitcontrols.length > 0);
          this.curClassSplits = data.splitcontrols;
          this.curClassIsRelay = (haveSplitControls && this.curClassSplits[0].code == "0");
          this.curClassLapTimes = (haveSplitControls && this.curClassSplits[0].code != "0" && this.curClassSplits.length > 1 && this.curClassSplits[this.curClassSplits.length - 1].code == "999");
          this.curClassIsUnranked = !(this.curClassSplits.every(function check(el) { return el.code != "-999"; })) || !(data.results.every(function check(el) { return el.status != 13; }));
          this.curClassHasBibs = (data.results[0].bib != undefined && data.results[0].bib != 0);
          this.curClassIsCourse = (data.results[0].class != undefined && !this.Time4oServer);
          this.curClassIsMassStart = (this.checkForMassStart(data) || this.curClassIsRelay);
          this.compactView = !(this.curClassIsRelay || this.curClassLapTimes || this.isMultiDayEvent);
          var fullView = !this.compactView;

          if (this.curClassSplits == null)
            this.curClassNumSplits = 0;
          else if (this.curClassIsRelay)
            this.curClassNumSplits = this.curClassSplits.length / 2 - 1;
          else if (this.curClassLapTimes)
            this.curClassNumSplits = (this.curClassSplits.length - 1) / 2;
          else
            this.curClassNumSplits = this.curClassSplits.length;

          this.curClassSplitsStatus = new Array(this.curClassNumSplits).fill(1);
          this.checkRadioControls(data);
          this.updateClassSplitsBest(data);
          this.updateResultVirtualPosition(data.results);
          this.predData = $.extend(true, [], data.results);
          this.setHighlight(data.results, this.highlightID);
          this.qualLim = this.setQualLimit(this.curClassName);
          this.updateQualLimMarks(data.results, this.qualLim);
          this.curClassNumberOfRunners = data.results.length;
          $('#numberOfRunners').html(this.curClassNumberOfRunners);

          var columns = Array();
          var col = 0;
          var isRelayClass = this.relayClasses.includes(data.className);
          var isSprintHeat = this.getSprintStage(data.className) > 0;

          columns.push({
            name: "place",
            title: "#",
            className: "dt-right",
            orderable: false,
            targets: [col++],
            data: "place",
            width: (_this.fixedTable ? "5%" : null),
            render: function (data) {
              return data;
            }
          });

          if (isRelayClass) {
            if (!haveSplitControls || !fullView)
              columns.push({
                name: "club",
                title: this.resources["_CLUB"],
                className: "dt-left",
                orderable: false,
                targets: [col++],
                data: "club",
                render: function (data, type, row) {
                  var param = (_this.Time4oServer ? row.clubId : row.club);
                  var clubShort = row.club;
                  if (param && param.length > 0)
                    param = param.replace('\'', '\\\'');
                  if (clubShort.length > _this.maxClubLength)
                    clubShort = _this.clubShort(clubShort);
                  return "<a class=\"relayclub\" href=\"javascript:LiveResults.Instance.viewClubResults('" + param + "')\">" + clubShort + "</a>";
                }
              });
            columns.push({
              name: "name",
              title: (haveSplitControls && fullView) ? this.resources["_CLUB"] + " / " + this.resources["_NAME"] : this.resources["_NAME"],
              className: "dt-left",
              orderable: false,
              targets: [col++],
              data: "name",
              render: function (data, type, row) {
                var param = (_this.Time4oServer ? row.clubId : row.club);
                var clubShort = row.club;
                var nameShort = row.name;
                if (row.name.length > _this.maxNameLength)
                  nameShort = _this.nameShort(row.name);
                if (param && param.length > 0)
                  param = param.replace('\'', '\\\'');
                if (clubShort.length > _this.maxClubLength)
                  clubShort = _this.clubShort(clubShort);
                var clubLink =
                  "<a class=\"relayclub\" href=\"javascript:LiveResults.Instance.viewClubResults('" + param + "')\">" + clubShort + "</a>";
                return (haveSplitControls && fullView ? clubLink + "<br>" + nameShort : nameShort);
              }
            });
          }
          else // Not curClassIsRelay
          {
            if (!(haveSplitControls || _this.isMultiDayEvent) || _this.curClassIsUnranked || (!fullView && !_this.curClassLapTimes))
              columns.push({
                name: "name2",
                title: this.resources["_NAME"],
                className: "dt-left",
                orderable: false,
                targets: [col++],
                data: "name",
                width: (_this.fixedTable ? "30%" : null),
                render: function (data, type) {
                  if (type === 'display')
                    return (data.length > _this.maxNameLength ? _this.nameShort(data) : data);
                  else
                    return data;
                }
              });

            columns.push({
              name: "club2",
              title: ((haveSplitControls || _this.isMultiDayEvent) && !_this.curClassIsUnranked && (fullView || _this.curClassLapTimes)) ? this.resources["_NAME"] + " / " + this.resources["_CLUB"] : this.resources["_CLUB"],
              className: "dt-left",
              orderable: false,
              targets: [col++],
              data: "club",
              width: (_this.fixedTable ? "20%" : null),
              render: function (data, type, row) {
                var param = (_this.Time4oServer ? row.clubId : row.club);
                var clubShort = row.club;
                if (param && param.length > 0)
                  param = param.replace('\'', '\\\'');
                if (clubShort.length > _this.maxClubLength)
                  clubShort = _this.clubShort(clubShort);
                var link = "<a class=\"club\" href=\"javascript:LiveResults.Instance.viewClubResults('" + param + "')\">" + clubShort + "</a>";
                if ((haveSplitControls || _this.isMultiDayEvent) && !_this.curClassIsUnranked && (fullView || _this.curClassLapTimes))
                  return (row.name.length > _this.maxNameLength ? _this.nameShort(row.name) : row.name) + "<br>" + link;
                else if (_this.fixedTable)
                  return clubShort;
                else
                  return link;
              }
            });
          }

          if (this.curClassIsCourse) {
            columns.push({
              name: "class",
              title: this.resources["_CLASS"],
              className: "dt-left",
              targets: [col++],
              data: "class",
              render: function (data, type, row) {
                var classRaw = row["class"];
                var classDisplay = _this.classShort(classRaw);
                if (classRaw && classRaw.length > 0)
                  classRaw = classRaw.replace('\'', '\\\'');
                return "<a href=\"javascript:LiveResults.Instance.chooseClass('" + classRaw + "')\">" + classDisplay + "</a>";
              }
            });
          }

          if (this.curClassHasBibs) {
            columns.push({
              name: "bib",
              title: "&#8470",
              className: "dt-right",
              orderable: !_this.fixedTable,
              targets: [col++],
              data: "bib",
              width: (_this.fixedTable ? "5%" : null),
              render: function (data, type) {
                if (type === 'display') {
                  var txt = "";
                  if (data < 0)       // Relay
                    txt += "<span class=\"bib\">" + (-data / 100 | 0) + "</span>";
                  else if (data > 0)  // Ordinary
                    txt += "<span class=\"bib\">" + data + "</span>";
                  return txt;
                }
                else
                  return Math.abs(data);
              }
            });
          }

          columns.push({
            name: "start",
            title: this.resources["_START"],
            className: "dt-right",
            orderable: !_this.fixedTable,
            type: "numeric",
            orderData: [col],
            targets: [col],
            data: "start",
            width: (_this.fixedTable ? "10%" : null),
            render: function (data, type, row) {
              if (type == "sort") {
                if (isNaN(parseInt(data)) || data == 0)
                  return Number.MAX_SAFE_INTEGER;
                else
                  return parseInt(data);
              }
              else if (row.start == "")
                return "";
              else {
                var txt = "";
                if (row.splits != undefined && row.splits["0_place"] >= 1) {
                  var place = "";
                  if (row.splits["0_place"] == 1)
                    place += "<span class=\"bestplace\"> ";
                  else
                    place += "<span class=\"place\"> ";
                  if (row.splits["0_place"] < 10 && _this.curClassNumberOfRunners >= 10)
                    place += "&numsp;"
                  place += "&#10072;" + row.splits["0_place"] + "&#10072; </span>"

                  if (fullView) {
                    if (row.splits["0_place"] == 1)
                      txt += "<span class=\"besttime\">";
                    else
                      txt += "<span>";
                    txt += "+" + _this.formatTime(Math.max(0, row.splits["0_timeplus"]), 0, _this.showTenthOfSecond) + place + "</span><br>";
                  }
                  txt += "<span>";
                  if (!fullView && row.splits["0_place"] >= 1)
                    txt += place;
                  txt += _this.formatTime(row.start, 0, false, true, true, true) + "</span>";
                }
                else
                  txt += _this.formatTime(row.start, 0, false, true, true, true);
                return txt;
              }
            }
          });

          col++;
          if (data.splitcontrols != null) {
            $.each(data.splitcontrols, function (key, value) {
              var refSp = _this.refSplit(key);
              if (value.code != 0 && value.code != 999 && !((_this.curClassIsRelay || _this.curClassLapTimes) && value.code > 100000)) // Code = 0 for exchange, 999 for leg time, 100000+ for leg passing
              {
                var splitName = value.name;
                if (splitName.length >= 10)
                  splitName = splitName.replace("Mellomtid", "M.tid");

                columns.push({
                  name: "splits." + value.code,
                  title: splitName,
                  visible: _this.curClassSplitsStatus[refSp] > 0,
                  className: "dt-right timePlaceWidth",
                  orderable: !_this.curClassIsUnranked,
                  type: "numeric",
                  orderData: [col + 1, col],
                  targets: [col],
                  data: "splits." + value.code,
                  render: function (data, type, row) {
                    if (type == "sort") {
                      if (data == "")
                        return Number.MAX_SAFE_INTEGER;
                      else if (isNaN(parseInt(data)))
                        return Number.MAX_SAFE_INTEGER - 1;
                      else
                        return parseInt(data);
                    }
                    else if (isNaN(parseInt(data)))
                      return data ?? "";
                    else {
                      if (!row.splits[value.code + "_place"])
                        return "";
                      else {
                        var txt = "";
                        var place = "";
                        if (!row.splits[value.code + "_estimate"] && row.splits[value.code + "_place"] == 1)
                          place += "<span class=\"bestplace\"> ";
                        else
                          place += "<span class=\"place\"> ";
                        if (_this.curClassNumberOfRunners >= 10 && (row.splits[value.code + "_place"] < 10 || row.splits[value.code + "_place"] == "-" || row.splits[value.code + "_place"] == "="))
                          place += "&numsp;"
                        place += "&#10072;" + row.splits[value.code + "_place"] + "&#10072;</span>";

                        // First line
                        if ((!fullView || _this.curClassIsRelay) && (row.splits[value.code + "_place"] != 1) && !_this.curClassIsUnranked && !_this.curClassLapTimes && (value.code > 0))
                        // Compact view or relay view, all but first place
                        {
                          txt += "<div class=\"";
                          if (row.splits[value.code + "_estimate"])
                            txt += "estimate ";
                          txt += "tooltip\">+" + _this.formatTime(row.splits[value.code + "_timeplus"], 0, _this.showTenthOfSecond)
                            + place + "<span class=\"tooltiptext\">"
                            + _this.formatTime(row.splits[value.code], 0, _this.showTenthOfSecond) + "</span></div>";
                        }
                        else
                        // Ordinary passing or first place at passing for relay (drop place if code is negative - unranked)
                        {
                          if (row.splits[value.code + "_estimate"])
                            if (row.splits[value.code + "_place"] == 1 && value.code > 0)
                              txt += "<span class=\"estimatebest\">";
                            else
                              txt += "<span class=\"estimate\">";
                          else if (row.splits[value.code + "_place"] == 1 && value.code > 0)
                            txt += "<span class=\"besttime\">";
                          else
                            txt += "<span>";
                          txt += _this.formatTime(row.splits[value.code], 0, _this.showTenthOfSecond);
                          if (value.code > 0)
                            txt += place;
                          txt += "</span>";
                        }
                        // Second line
                        if ((fullView && _this.curClassIsRelay || _this.curClassLapTimes) && (row.splits[(value.code + 100000) + "_timeplus"] != undefined))
                        // Relay passing, second line with leg time to passing 
                        {
                          txt += "<br><span class=";
                          var legplace = "";

                          if (row.splits[value.code + 100000 + "_estimate"]) {
                            if (row.splits[(value.code + 100000) + "_place"] == 1) {
                              txt += "\"estimatebest\">";
                              legplace += "<span class=\"place\"> ";
                            }
                            else {
                              txt += "\"estimate\">";
                              legplace += "<span class=\"place\"> ";
                            }
                          }
                          else if (row.splits[(value.code + 100000) + "_place"] == 1) {
                            txt += "\"besttime\">";
                            legplace += "<span class=\"bestplace\"> ";
                          }
                          else {
                            txt += "\"legtime\">";
                            legplace += "<span class=\"place\"> ";
                          }

                          if (_this.curClassNumberOfRunners >= 10 && (row.splits[(value.code + 100000) + "_place"] < 10 || row.splits[(value.code + 100000) + "_place"] == "-"))
                            legplace += "&numsp;"
                          legplace += "&#10072;" + row.splits[(value.code + 100000) + "_place"] + "&#10072;</span>";
                          txt += _this.formatTime(row.splits[(value.code + 100000)], 0, _this.showTenthOfSecond);
                          txt += legplace + "</span>";
                        }
                        else if ((row.splits[value.code + "_timeplus"] != undefined) && fullView && !_this.curClassIsRelay && (value.code > 0) && row.splits[value.code + "_place"] > 1)
                        // Second line for ordinary passing (drop if code is negative - unranked)
                        {
                          txt += "<br><span class=";
                          if (row.splits[value.code + "_estimate"])
                            txt += "\"estimate\">+";
                          else
                            txt += "\"plustime\">+";
                          txt += _this.formatTime(Math.abs(row.splits[value.code + "_timeplus"]), 0, _this.showTenthOfSecond) + "</span>";
                          if (_this.curClassNumberOfRunners >= 10)
                            txt += "<span class=\"hideplace\"> &numsp;<i>&#10072;..&#10072;</i></span>";
                          else
                            txt += "<span class=\"hideplace\"> <i>&#10072;..&#10072;</i></span>";
                        }
                      }
                      return txt;
                    }
                  }
                });
                col++;
                columns.push({
                  name: "splits." + value.code + "_status",
                  title: value.name + "_Status",
                  className: "noVis",
                  visible: false,
                  targets: [col++],
                  type: "numeric",
                  data: "splits." + value.code + "_status",
                  render: function (data) {
                    return data ?? "";
                  }
                });
              }
            });
          }

          columns.push({
            name: "finish",
            title: this.resources["_CONTROLFINISH"],
            className: "dt-right timePlaceWidth",
            type: "numeric",
            orderData: [col + 1, col, 0],
            targets: [col],
            orderable: !_this.fixedTable,
            data: "result",
            width: (_this.fixedTable ? "10%" : null),
            render: function (data, type, row) {
              if (type == "sort") {
                if (data < 0 || data == "")
                  return Number.MAX_SAFE_INTEGER;
                else if (isNaN(parseInt(data)))
                  return Number.MAX_SAFE_INTEGER - 1;
                else
                  return parseInt(data);
              }
              else if (isNaN(parseInt(data)))
                return data;

              var res = "";
              if (row.place == "-" || row.place == "" || row.place == "F")
                res += _this.formatTime(row.result, row.status, _this.showTenthOfSecond);
              else {
                var place = "";
                if ((haveSplitControls || _this.isMultiDayEvent) && (row.place == 1)) {
                  res += "<span class=\"besttime\">";
                  place += "<span class=\"bestplace\"> ";
                }
                else {
                  res += "<span>";
                  place += "<span class=\"place\"> ";
                }
                if (_this.curClassNumberOfRunners >= 10 && (row.place < 10 || row.place == "-" || row.place == "="))
                  place += "&numsp;"
                place += "&#10072;" + row.place + "&#10072;</span>";

                if (!isSprintHeat || _this.showTimesInSprint)
                  res += _this.formatTime(row.result, row.status, _this.showTenthOfSecond);
                res += place + "</span>";

                if ((haveSplitControls || _this.isMultiDayEvent) && fullView && !(_this.curClassIsRelay) && !(_this.curClassLapTimes) && row.status == 0 && row.place > 1) {
                  res += "<br><span class=\"plustime\">+" + _this.formatTime(row.timeplus, row.status, _this.showTenthOfSecond) + "</span>";
                  if (_this.curClassNumberOfRunners >= 10)
                    res += "<span class=\"hideplace\"> &numsp;<i>&#10072;..&#10072;</i></span>";
                  else
                    res += "<span class=\"hideplace\"> <i>&#10072;..&#10072;</i></span>";
                }
              }
              if (haveSplitControls && (fullView && _this.curClassIsRelay || _this.curClassLapTimes) && (row.splits["999_place"] != undefined)) {
                if (row.splits[(999)] > 0) {
                  var legplace = "";
                  res += "<br><span class=";
                  if (row.splits["999_place"] == 1) {
                    res += "\"besttime\">";
                    legplace += "<span class=\"bestplace\"> ";
                  }
                  else {
                    res += "\"legtime\">";
                    legplace += "<span class=\"place\"> ";
                  }
                  if (_this.curClassNumberOfRunners >= 10 && (row.splits["999_place"] < 10 || row.splits["999_place"] == "-"))
                    legplace += "&numsp;"
                  legplace += "&#10072;" + row.splits["999_place"] + "&#10072;</span>";
                  res += _this.formatTime(row.splits[(999)], 0, _this.showTenthOfSecond) + legplace + "</span>";
                }
              }
              return res;
            }
          });

          col++;
          columns.push({
            name: "status",
            title: "Status",
            className: "noVis",
            visible: false,
            targets: [col++],
            type: "numeric",
            data: "status"
          });

          if (!(haveSplitControls || _this.isMultiDayEvent) || !fullView || _this.curClassLapTimes) {
            columns.push({
              name: "diff",
              title: "Diff",
              visible: (!isSprintHeat || _this.showTimesInSprint) && (!_this.curClassIsUnranked || _this.fixedTable),
              className: "dt-right timeWidth",
              orderable: true,
              orderData: [col - 1, col - 2, 0],
              targets: [col++],
              data: "timeplus",
              width: (this.fixedTable ? "10%" : null),
              render: function (data, type, row) {
                if (isNaN(parseInt(data)))
                  return data;
                var res = "";
                if (row.status == 0) {
                  res += "<span class=\"plustime\">+";
                  res += _this.formatTime(Math.max(0, row.timeplus), row.status, _this.showTenthOfSecond) + "</span>";
                }
                return res;
              }
            });
          }
          else
            if (_this.curClassIsRelay && fullView) {
              columns.push({
                name: "diff2",
                title: "Diff",
                className: "dt-right",
                orderable: false,
                targets: [col++],
                data: "timeplus",
                render: function (data, type, row) {
                  if (isNaN(parseInt(data)) && isNaN(parseInt(row.splits["999_place"])))
                    return data;
                  var res = "<span>";
                  if (row.status == 0 && row.place > 0)
                    res += "+" + _this.formatTime(Math.max(0, row.timeplus), row.status, _this.showTenthOfSecond);
                  res += "</span><br>";
                  if (row.splits["999_place"] > 0)
                    res += "<span class=\"legtime\">+" + _this.formatTime(Math.max(0, row.splits["999_timeplus"]), 0, _this.showTenthOfSecond) + "</span>";
                  return res;
                }
              });
            }

          if (this.isMultiDayEvent && !courseResults) {
            columns.push({
              name: "total2",
              title: this.resources["_TOTAL"],
              className: "dt-right timePlaceWidth",
              type: "numeric",
              orderData: [col + 1, col, 0],
              targets: [col],
              data: "totalresult",
              render: function (data, type, row) {
                if (type == "sort")
                  return parseInt(data);
                if (isNaN(parseInt(data)))
                  return data;
                if (row.totalplace == "-" || row.totalplace == "") {
                  return _this.formatTime(row.totalresult, row.totalstatus);
                }
                else {
                  var totalplace = "";
                  var totalres = "";
                  if (row.totalplace == 1) {
                    totalres += "<span class=\"besttime\">";
                    totalplace += "<span class=\"bestplace\"> ";
                  }
                  else {
                    totalres += "<span>";
                    totalplace += " <span class=\"place\"> ";
                  }
                  if (row.totalplace < 10 && _this.curClassNumberOfRunners >= 10)
                    totalplace += "&numsp;"
                  totalplace += "&#10072;" + row.totalplace + "&#10072;</span>";
                  totalres += _this.formatTime(row.totalresult, row.totalstatus) + totalplace + "</span>";
                  if (fullView && row.totalplace > 1) {
                    totalres += "<br><span class=\"plustime\">+";
                    totalres += _this.formatTime(row.totalplus, row.totalstatus) + "</span>";
                    if (_this.curClassNumberOfRunners >= 10)
                      totalres += "<span class=\"hideplace\"> &numsp;<i>&#10072;..&#10072;</i></span>";
                    else
                      totalres += "<span class=\"hideplace\"> <i>&#10072;..&#10072;</i></span>";
                  }
                  return totalres;
                }
              }
            });

            col++;
            columns.push({
              name: "totalstatus",
              title: "TotalStatus",
              visible: false,
              className: "noVis",
              targets: [col++],
              type: "numeric",
              data: "totalstatus"
            });

            if (!fullView) {
              columns.push({
                name: "totaldiff",
                title: "Diff",
                orderable: false,
                targets: [col++],
                data: "totalplus",
                render: function (data, type, row) {
                  if (isNaN(parseInt(data)))
                    return data;
                  if (row.totalstatus != 0)
                    return "";
                  else {
                    var res = "";
                    if (row.totalplace == 1)
                      res += "<span class=\"besttime\">+";
                    else
                      res += "<span class=\"plustime\">+";
                    res += _this.formatTime(row.totalplus, row.totalstatus) + "</span>";
                    return res;
                  }
                }
              });
            }
          }
          columns.push({
            name: "VP",
            title: "VP",
            visible: false,
            className: "noVis",
            targets: [col++],
            data: "virtual_position"
          });
          $('#' + this.resultsDiv).height(0);

          this.currentTable = $('#' + this.resultsDiv).DataTable({
            stateSave: true,
            stateDuration: -1,
            stateSaveParams: function (settings, data) {
              delete data.order;
              data.compId = _this.competitionId;
            },
            stateLoadParams: (settings, data) => {
              if (!data || data.compId !== this.competitionId)
                return false;
              return true;
            },
            ...(!_this.fixedTable && { scrollY: _this.calculateScrollY() + 'px', scrollCollapse: true }),
            fixedColumns: { leftColumns: 2 },
            scrollX: true,
            paging: false,
            layout: {
              topStart: null,
              topEnd: null,
              bottomStart: null,
              bottomEnd: null
            },
            data: data.results,
            order: [[col - 1, "asc"]],
            columns: columns,
            destroy: true,
            preDrawCallback: function (settings) {
              var api = new $.fn.dataTable.Api(settings);
              if (api.order()[0] != undefined && api.order()[0][0] !== col - 1)
                $("#" + _this.txtResetSorting).html("&nbsp;&nbsp;<a href=\"javascript:LiveResults.Instance.resetSorting()\">&#8635;" + _this.resources["_RESETTODEFAULT"] + "</a>");
            },
          });

          new DataTable.Buttons(this.currentTable, {
            name: 'commands',
            buttons: [
              {
                extend: 'colvis',
                text: '',
                dropIcon: false,
                className: 'fa-solid fa-columns',
                columns: ':not(.noVis)'
              }
            ]
          });
          $('#colSelector').html('');
          this.currentTable.buttons(0, null).containers().appendTo($('#colSelector'));
          if (!this.fixedTable)
            this.updateScrollY();

          // Scroll to initial view 
          if (data.results[0].progress != undefined) {
            var scrollBody = $(this.currentTable.table().container()).find('.dt-scroll-body');
            var maxScroll = scrollBody[0].scrollWidth - scrollBody[0].clientWidth;
            if (maxScroll > 5) {
              var clubBibWidth = 0;
              if (this.curClassIsUnranked || (this.compactView && !this.curClassLapTimes)) // Club and bib col 
                clubBibWidth = 9 + parseInt($('#' + this.resultsDiv + ' thead th:eq(2)').css('width'))
                  + (this.curClassHasBibs ? 9 + parseInt($('#' + this.resultsDiv + ' thead th:eq(3)').css('width')) : 0);
              else // Bib col
                clubBibWidth = (this.curClassHasBibs ? 9 + parseInt($('#' + this.resultsDiv + ' thead th:eq(2)').css('width')) : 0);

              var scrollLength = 0;
              if (data.results[0].progress > 0 && data.results[0].progress < 50)
                scrollLength = clubBibWidth;
              else if (data.results[0].progress >= 50)
                scrollLength = maxScroll;

              if (scrollLength > 0) {
                scrollBody.scrollLeft(scrollLength);
              }
            }
          }

          if (!this.Time4oServer && !this.EmmaServer)
            this.lastClassHash = data.hash;
          this.updateClassRunnerCount(data.results);
          if (this.isCompToday()) {
            this.updatePredictedTimes(true); // Insert times only
            if (!this.resultView && this.lastchanged)
              this.resUpdateTimeout = setTimeout(function () { _this.checkForChanges(); }, this.updateInterval);
            else if (!this.resultView)
              this.resUpdateTimeout = setTimeout(function () { _this.checkForClassUpdate(); }, this.updateInterval);
            this.startPredictedTimeTimer();
          }
        }
      }
    };


    AjaxViewer.prototype.setHighlight = function (results, highlightID) {
      if (highlightID == null)
        return;
      for (var j = 0; j < results.length; j++) {
        if (results[j].dbid == highlightID) {
          if (results[j].DT_RowClass == "firstnonqualifier" || results[j].DT_RowClass == "yellow_row_fnq")
            results[j].DT_RowClass = "yellow_row_fnq";
          else
            results[j].DT_RowClass = "yellow_row";
        }
        else {
          if (results[j].DT_RowClass == "yellow_row")
            results[j].DT_RowClass = "nostyle";
          else if (results[j].DT_RowClass == "yellow_row_fnq")
            results[j].DT_RowClass = "firstnonqualifier";
        }
      }
    }


    AjaxViewer.prototype.setAutomaticUpdate = function (val) {
      this.updateAutomatically = val;
      if (this.updateAutomatically) {
        $("#" + this.setAutomaticUpdateText).html("<b>" + this.resources["_AUTOUPDATE"] + ":</b> " + this.resources["_ON"] + " | <a href=\"javascript:LiveResults.Instance.setAutomaticUpdate(false);\">" + this.resources["_OFF"] + "</a>");
        this.updateLastPassings();
        this.streams.runners?.resume();
        this.streams.radio?.resume();
        this.updateClassList();
        if (this.pendingNavigation)
          this.pendingNavigation();
        else if (this.resultView)
          this.loadResultView(true);
        else
          this.checkForClassUpdate();
      }
      else {
        const pending = this.pendingNavigation;
        this.stopResultView();
        this.pendingNavigation = pending;
        clearTimeout(this.resUpdateTimeout);
        clearTimeout(this.passingsUpdateTimer);
        clearTimeout(this.radioPassingsUpdateTimer);
        for (const name of Object.keys(this.streams))
          this.stopStream(name);
        clearTimeout(this.classUpdateTimer);
        this.classUpdateTimer = null;
        this.classListController?.abort();
        this.classListController = null;
        this.classListRequest = null;
        $("#" + this.setAutomaticUpdateText).html("<b>" + this.resources["_AUTOUPDATE"] + ":</b> <a href=\"javascript:LiveResults.Instance.setAutomaticUpdate(true);\">" + this.resources["_ON"] + "</a> | " + this.resources["_OFF"] + "");
        if (this.currentTable) {
          $.each(this.currentTable.fnGetNodes(), function (idx, obj) {
            for (var i = 4; i < obj.childNodes.length; i++) {
              var innerHtml = obj.childNodes[i].innerHTML;
              if (innerHtml.indexOf("<i>(") >= 0) {
                obj.childNodes[i].innerHTML = "<td class=\"left\"></td>";
              }
            }
          });
        }
      }
    };


    AjaxViewer.prototype.updateResultVirtualPosition = function (data, updateIdx = true) {
      if (this.curClassIsMassStart) {
        // Append results from splits backwards (by place on actual split)
        data.sort((a, b) => this.sortByDistAndSplitPlace(a, b));
      }
      else { // Advanced virtual-sorting for individual races
        data.sort((a, b) => this.resultSorter(a, b));
        // Move down runners that have not finished to the correct place
        var firstFinishedIdx = data.findIndex(item => item.place != "");
        if (firstFinishedIdx == -1)
          firstFinishedIdx = data.length;
        var notFinished = data.splice(0, firstFinishedIdx);
        notFinished.sort(this.sortByDist);
        for (var i = 0; i < notFinished.length; i++) {
          this.insertIntoResults(notFinished[i], data);
        }
      }
      // Update virtual positions
      for (var i = 0; i < data.length; i++) {
        data[i].virtual_position = i;
        if (updateIdx)
          data[i].idx = i;
      }
    };

    // Sort results by the one that have run longest on the course
    AjaxViewer.prototype.sortByDist = function (a, b) {
      if (a.progress == 0 && b.progress == 0) {
        if (a.start && !b.start)
          return -1;
        if (!a.start && b.start)
          return 1;
        if (a.start == b.start)
          if (a.bib != undefined && b.bib != undefined)
            return Math.abs(a.bib) - Math.abs(b.bib);
          else
            return 0;
        if (a.start == -999 || b.start == -999) // Place open start lower
          return b.start - a.start;
        else
          return a.start - b.start;
      }
      else
        return b.progress - a.progress;
    };

    // Sort results by the one that have run longest on the course, and if they are on the same split, place on that split
    // "MassStart-Sorting"
    AjaxViewer.prototype.sortByDistAndSplitPlace = function (a, b) {
      var sortStatusA = a.status == 9 || a.status == 10 || a.status == 13 ? 0 : a.status;
      var sortStatusB = b.status == 9 || b.status == 10 || b.status == 13 ? 0 : b.status;
      if (sortStatusA != sortStatusB) {
        if (sortStatusA == 0)
          return -1;
        else if (sortStatusB == 0)
          return 1;
        else
          return sortStatusB - sortStatusA;
      }
      if (a.progress == 100 && b.progress == 100) {
        if (a.result != b.result)
          return a.result - b.result;
        else if (a.place == "=" && b.place != "=")
          return 1;
        else if (b.place == "=" && a.place != "=")
          return -1;
        else if (a.place != b.place)
          return a.place - b.place;
        else if (a.bib != undefined && b.bib != undefined)
          return Math.abs(a.bib) - Math.abs(b.bib);
        else if (a.dbid != undefined && b.dbid != undefined)
          return a.dbid - b.dbid;
        else
          return 0;
      }
      if (a.progress == 0 && b.progress == 0) {
        if (a.start && !b.start)
          return -1;
        if (!a.start && b.start)
          return 1;
        if (a.start == b.start)
          if (a.bib != undefined && b.bib != undefined)
            return Math.abs(a.bib) - Math.abs(b.bib);
          else
            return 0;
        if (a.start == -999 || b.start == -999) // Place open start lower
          return b.start - a.start;
        else
          return a.start - b.start;
      }
      if (a.progress == b.progress && a.progress > 0 && a.progress < 100) {
        // Both have reached the same split
        if (this.curClassSplits != null) {
          for (var s = this.curClassSplits.length - 1; s >= 0; s--) {
            var splitCode = this.curClassSplits[s].code;
            if (a.splits[splitCode + "_place"]) {
              var diff = a.splits[splitCode + "_place"] - b.splits[splitCode + "_place"];
              if (diff == 0 && a.bib != undefined && b.bib != undefined)
                return Math.abs(a.bib) - Math.abs(b.bib);
              else
                return diff;
            }
          }
        }
      }
      return b.progress - a.progress;
    };

    // Inserts a result in the array of results.
    // The result to be inserted is assumed to have same or less progress than all other results already in the array
    AjaxViewer.prototype.insertIntoResults = function (result, data) {
      if (this.curClassSplits != null) {
        for (var s = this.curClassSplits.length - 1; s >= 0; s--) {
          var splitTime = result.splits[this.curClassSplits[s].code];
          if (splitTime) {
            var othersAtSplit = false;
            for (var i = 0; i < data.length; i++) {
              var splitTimeOther = data[i].splits[this.curClassSplits[s].code];
              if (splitTimeOther) {
                othersAtSplit = true;
              }
              // Insert result before results with "-"" as placemark and before the first result with worse time  
              if (data[i].place == "-" || (splitTimeOther != "" && splitTimeOther > splitTime)) {
                data.splice(i, 0, result);
                return;
              }
            }
            // If othersAtSplit there exists results at this split, but all are better than this one -> append last
            if (othersAtSplit) {
              data.push(result);
              return;
            }
          }
        }
      }
      if (result.start != "") {
        var startTime = (result.start == -999 ? 8640000 : result.start);
        for (var i = 0; i < data.length; i++) {

          if (result.place == "" && data[i].place != "-" && data[i].place != "")
            continue;

          if (data[i].place == "-" || data[i].start != "" && data[i].start > startTime && result.progress == 0 && data[i].progress == 0) {
            data.splice(i, 0, result);
            return;
          }
        }
      }
      data.push(result);
    };


    AjaxViewer.prototype.compareResults = function (a, b, unfinishedFirst) {
      var aStatus = (a.status == 13 ? 0 : a.status);
      var bStatus = (b.status == 13 ? 0 : b.status);
      if (a.place != "" && b.place != "") {
        if (aStatus != bStatus)
          if (aStatus == 0)
            return -1
          else if (bStatus == 0)
            return 1
          else
            return bStatus - aStatus;
        else {
          if (a.result == b.result) {
            if (a.place == "=" && b.place != "=")
              return 1;
            else if (b.place == "=" && a.place != "=")
              return -1;
            else if (a.place != b.place)
              return a.place - b.place;
            else if (a.bib != undefined && b.bib != undefined)
              return a.bib - b.bib;
            else if (a.dbid != undefined && b.dbid != undefined)
              return a.dbid - b.dbid;
            else
              return 0;
          }
          else {
            return a.result - b.result;
          }
        }
      }
      else if (a.place != "") {
        return unfinishedFirst ? 1 : -1;
      }
      else if (b.place != "") {
        return unfinishedFirst ? -1 : 1;
      }
      else {
        return 0;
      }
    };


    AjaxViewer.prototype.resultSorter = function (a, b) {
      return this.compareResults(a, b, true);
    };

    // Same as resultSorter, but keeps not finshed runners between completed ones and diqualified ones
    AjaxViewer.prototype.resultListSorter = function (a, b) {
      return this.compareResults(a, b, false);
    };

    AjaxViewer.prototype.startListSorter = function (a, b) {
      if (a.start - b.start != 0)
        return a.start - b.start;
      else if (a.bib - b.bib != 0)
        return a.bib - b.bib;
      else
        return a.dbid - b.dbid;
    }


    AjaxViewer.prototype.newWin = function () {
      var url = "";
      if (this.EmmaServer)
        url += 'emma/';
      url += 'followfull.php?comp=' + this.competitionId + '&lang=' + this.language;
      if (this.curClassName != null) {
        url += '&class=' + encodeURIComponent(this.curClassName);
        if (!this.compactView)
          url += '&fullview';
      }
      else
        url += '&club=' + encodeURIComponent(this.curClubName);
      window.open(url, '', 'status=0,toolbar=0,location=0,menubar=0,directories=0,scrollbars=1,resizable=1');
    };


    AjaxViewer.prototype.viewClubResults = function (clubName) {
      this.stopResultView();
      this.resultView = null;
      if (this.animating) {
        this.curClubName = clubName;
        this.curClassName = this.curSplitView = this.curRelayView = null;
        if (!this.isSingleClass)
          window.location.hash = "club::" + clubName;
        this.pendingNavigation = () => this.viewClubResults(clubName);
        this.scheduleResultView(this.resultGeneration, 100, this.pendingNavigation);
        return;
      }
      this.resultRendered = false;
      this.resultNeedsRender = false;
      this.resultStructure = null;
      this.resultFailures = 0;
      clearTimeout(this.updatePredictedTimeTimer);
      this.inactiveTimer = 0;
      if (this.currentTable != null && DataTable.isDataTable('#' + this.resultsDiv)) {
        try {
          this.currentTable.destroy();
        }
        catch { }
      }
      this.currentTable = null;
      $('#divResults').html('');
      $('#divLivelox').html('');
      $('#' + this.txtResetSorting).html('');
      this.curClubName = clubName;
      this.curClassName = null;
      this.curSplitView = null;
      this.curRelayView = null;
      $('#classRunnerCount').html('');
      $('#resultsHeader').html(this.resources["_LOADINGRESULTS"]);
      $('#openInNewWindowBtn').show();

      this.resultView = { kind: "club", id: clubName };
      if (!this.isSingleClass)
        window.location.hash = "club::" + clubName;
      return this.loadResultView(true);
    };


    AjaxViewer.prototype.updateClubResults = function (data, expTime) {
      if (this.curClubName == null)
        return;
      var _this = this;
      if (!this.resultView && data.rt > 0)
        this.clubUpdateInterval = data.rt * 1000;
      $('#updateinterval').html(this.clubUpdateInterval / 1000);
      $('#liveIndicator').html('');
      if (expTime) {
        var lastUpdate = new Date();
        lastUpdate.setTime(expTime - this.clubUpdateInterval + 1000);
        $('#lastupdate').html(new Date(lastUpdate).toLocaleTimeString());
      }
      if (data != null && data.status == "OK") {
        if (this.Time4oServer && !this.resultView)
          data = this.Time4oClubResultsToLiveres(data, _this.activeClasses);
        if (data.clubName != null)
          $('#' + this.resultsHeaderDiv).html('<b>' + data.clubName + '</b>');

        data.results = Array.isArray(data.results)
          ? data.results.filter(item => item != null) // removes null and undefined
          : [];
        if (data.results != null) {
          var hasPace = false;
          $.each(data.results, function (idx, res) {
            if (res.pace > 0)
              hasPace = true;
            res.placeSortable = res.place;
            if (res.place == "-")
              res.placeSortable = 999999;
            if (res.place == "")
              res.placeSortable = 9999;
            if (res.place == "F")
              res.placeSortable = 0;
          });

          var numberOfRunners = data.results.length;
          $('#numberOfRunners').html(numberOfRunners);
          this.updateClassRunnerCount(data.results);
          this.curClubSplits = (data.numSplits == undefined ? 0 : data.numSplits);

          var columns = Array();
          var col = 0;
          columns.push({
            name: "place",
            title: "#",
            className: "dt-right",
            orderData: [1],
            targets: [col++],
            data: "place"
          });
          columns.push({
            name: "placesortable",
            title: "placeSortable",
            className: "noVis",
            visible: false,
            data: "placeSortable",
            targets: [col++],
            render: function (data, type, row) {
              if (type == "sort")
                return row.placeSortable;
              else
                return data;
            }
          });
          columns.push({
            name: "name",
            title: this.resources["_NAME"],
            className: "dt-left",
            targets: [col++],
            data: "name",
            render: function (data, type) {
              if (type === 'display') {
                if (data.length > _this.maxNameLength)
                  return _this.nameShort(data);
                else
                  return data;
              }
              else
                return data;
            }
          });
          columns.push({
            name: "class",
            title: this.resources["_CLASS"],
            className: "dt-left",
            targets: [col++],
            data: "class",
            render: function (data, type, row) {
              var param = row["class"];
              if (param && param.length > 0)
                param = param.replace('\'', '\\\'');
              return "<a href=\"javascript:LiveResults.Instance.chooseClass('" + param + "')\">" + row["class"] + "</a>";
            }
          });
          columns.push({
            name: "bib",
            title: "&#8470;",
            className: "dt-right",
            orderData: [col + 1],
            targets: [col++],
            data: (_this.EmmaServer ? null : "bib"),
            render: function (data, type, row) {
              if (type === 'display') {
                if (row.bib < 0) // Relay
                  return "<span class=\"bib\">" + (-row.bib / 100 | 0) + "</span>";
                else if (row.bib > 0)       // Ordinary
                  return "<span class=\"bib\">" + row.bib + "</span>";
                else
                  return "";
              }
              else
                return data;
            }
          });
          columns.push({
            name: "bibsortable",
            title: "bibSortable",
            className: "noVis",
            visible: false,
            data: (_this.EmmaServer ? null : "bib"),
            targets: [col++],
            render: function (data) {
              return Math.abs(data);
            }
          });
          columns.push({
            name: "start",
            title: this.resources["_START"],
            className: "dt-right",
            type: "numeric",
            orderData: [col + 1],
            targets: [col++],
            data: "start",
            render: function (data, type, row) {
              if (row.start == "") {
                return "";
              }
              else {
                return _this.formatTime(row.start, 0, false, true, true, true)
              }
            }
          });
          columns.push({
            name: "startsortable",
            title: "startSortable",
            className: "noVis",
            visible: false,
            data: "start",
            targets: [col++],
            data: "start",
            render: function (data) {
              if (data < 0) // Open start
                return 99999999;
              else if (data == "")
                return 0;
              else
                return data;
            }
          });

          for (var i = 0; i < this.curClubSplits; i++) {
            var splitName = "M" + (i + 1);
            columns.push({
              name: splitName,
              title: splitName,
              className: "dt-right timePlaceWidth",
              type: "numeric",
              targets: [col++],
              data: "result", // using dummy variable to be replaced in the render function
              render: function (data, type, row, meta) {
                if (data != "" && isNaN(parseInt(data)))
                  return data;
                var idx = meta.col - 8;
                time = (row.splits[idx] == undefined ? null : row.splits[idx].time);
                var NA = (time == null || time == "");
                if (type == "sort") {
                  if (NA)
                    return 999999;
                  else if (time == -1)
                    return 999998;
                  else
                    return time;
                }
                if (NA)
                  return '<div style="background-color: #CCCCCC;">&nbsp;</div>';
                if (time == -1)
                  return "";
                var place = row.splits[idx].place;
                var placeTxt = "<span class=\"place\"> ";
                if (place < 10)
                  placeTxt += "&numsp;"
                placeTxt += "&#10072;" + (place > 0 ? place : "-") + "&#10072;</span>";
                var txt = "";
                if (place == 1) {
                  txt += _this.formatTime(time, 0, _this.showTenthOfSecond) + placeTxt;
                }
                else {
                  txt += "<div class=\"";
                  txt += "tooltip\">+" + _this.formatTime(row.splits[idx].timeplus, 0, _this.showTenthOfSecond)
                    + placeTxt + "<span class=\"tooltiptext\">"
                    + _this.formatTime(time, 0, _this.showTenthOfSecond) + "</span></div>";
                }
                return txt;
              }
            });
          };

          columns.push({
            name: "finish",
            title: this.resources["_CONTROLFINISH"],
            className: "dt-right timePlaceWidth",
            type: "numeric",
            orderData: [col + 1, col, 0],
            targets: [col],
            data: "result",
            defaultContent: "undefined",
            render: function (data, type, row) {
              if (isNaN(parseInt(data)))
                return data;
              if (type == "sort")
                return parseInt(data);
              if (row.place == "-" || row.place == "" || row.place == "F") {
                return _this.formatTime(row.result, row.status);
              }
              var place = row.place;
              var placeTxt = "<span class=\"place\"> ";
              if (place < 10)
                placeTxt += "&numsp;"
              placeTxt += "&#10072;" + (place > 0 ? place : "-") + "&#10072;</span>";
              txt = _this.formatTime(row.result, 0, _this.showTenthOfSecond) + placeTxt;
              return txt;
            }
          });

          col++;
          columns.push({
            name: "status",
            title: "Status",
            className: "noVis",
            visible: false,
            targets: [col++],
            type: "numeric",
            data: "status"
          });
          columns.push({
            name: "diff",
            title: "Diff",
            className: "dt-right",
            orderable: true,
            targets: [col++],
            data: "timeplus",
            render: function (data, type, row) {
              if (isNaN(parseInt(data)))
                return data;
              if (type === 'display') {
                if (row.status == 0)
                  return "<span class=\"plustime\">+" + _this.formatTime(row.timeplus, row.status) + "</span>";
                else
                  return "";
              }
              else {
                if (row.status == 0)
                  return row.timeplus;
                else
                  return 999999;
              }
            }
          });
          if (hasPace) {
            columns.push({
              name: "pace",
              title: "m/km",
              className: "dt-right",
              orderable: true,
              targets: [col++],
              data: "pace",
              render: function (data, type, row) {
                if (row.status == 0 && data > 0) {
                  if (type === 'display')
                    return "<span class=\"plustime\">" + _this.formatTime(data, 0) + "</span>";
                  else
                    return data;
                }
                else if (type === 'display')
                  return "";
                else
                  return 999999;
              }
            });
          }
          this.currentTable = $('#' + this.resultsDiv).DataTable({
            stateSave: true,
            stateDuration: -1,
            stateSaveParams: function (settings, data) {
              delete data.order;
              data.compId = _this.competitionId;
            },
            stateLoadParams: (settings, data) => {
              if (!data || data.compId !== this.competitionId)
                return false;
              return true;
            },
            ...(!_this.fixedTable && { scrollY: _this.calculateScrollY() + 'px', scrollCollapse: true }),
            fixedColumns: { leftColumns: 2 },
            scrollX: true,
            paging: false,
            layout: {
              topStart: null,
              topEnd: null,
              bottomStart: null,
              bottomEnd: null
            },
            data: data.results,
            order: [[1, 'asc'], [7, 'asc'], [5, 'asc']],
            columnDefs: columns,
            destroy: true,
            preDrawCallback: function (settings) {
              var api = new $.fn.dataTable.Api(settings);
              if (api.order()[0] != undefined && api.order()[0][0] !== 1)
                $("#" + _this.txtResetSorting).html("&nbsp;&nbsp;<a href=\"javascript:LiveResults.Instance.resetSorting()\">&#8635;" + _this.resources["_RESETTODEFAULT"] + "</a>");
            }
          });

          new DataTable.Buttons(this.currentTable, {
            name: 'commands',
            buttons: [
              {
                extend: 'colvis',
                text: '',
                dropIcon: false,
                className: 'fa-solid fa-columns',
                columns: ':not(.noVis)'
              }
            ]
          });
          $('#colSelector').html('');
          this.currentTable.buttons(0, null).containers().appendTo($('#colSelector'));
          if (!this.fixedTable)
            this.updateScrollY();
          if (!this.Time4oServer && !this.EmmaServer)
            this.lastClubHash = data.hash;
        }
      }
      this.updateClubOrder(); // Update position in table
      if (this.isCompToday()) {
        if (!this.resultView)
          this.resUpdateTimeout = setTimeout(function () { _this.checkForClubUpdate(); }, _this.clubUpdateInterval);
        this.updateClubTimes();
      }
    };


    AjaxViewer.prototype.updateClubTimes = function (startTimer = true) {
      if (this.currentTable == null || this.curClubName == null || !this.isCompToday())
        return;
      try {
        var _this = this;
        var dt = new Date();
        var currentTimeZoneOffset = -1 * new Date().getTimezoneOffset();
        var eventZoneOffset = ((dt.dst() ? 2 : 1) + this.eventTimeZoneDiff) * 60;
        var timeZoneDiff = eventZoneOffset - currentTimeZoneOffset;
        var time = 100 * Math.round((dt.getSeconds() + (60 * dt.getMinutes()) + (60 * 60 * dt.getHours())) - (this.serverTimeDiff / 1000) + (timeZoneDiff * 60));
        var timeServer = (dt - this.serverTimeDiff) / 1000;
        var table = this.currentTable;
        var data = table.data().toArray();
        var offset = 8;
        var colFinish = offset + this.curClubSplits;

        // *** Write running times and highlight new results ***
        for (var i = 0; i < data.length; i++) {
          var row = table.row(i).node();

          // Highlight finish
          if (this.EmmaServer && $(row).hasClass('new_result')) {
            $(row).addClass('red_row');
          }
          else {
            var changed = parseInt(data[i].changed);
            var noStartStatus = (data[i].status != 9 && data[i].status != 10);
            var highlight = (noStartStatus && changed > 0 && (timeServer - data[i].changed < this.highTime));

            if (this.curClubSplits == 0) { // No splits, highlight row
              if (highlight) {
                if (!$(row).hasClass('red_row')) {
                  $(row).addClass('red_row');
                }
              }
              else if ($(row).hasClass('red_row')) {
                $(row).removeClass('red_row');
              }
            }
            else { // Highlight finish and diff
              if (highlight && (data[i].highlight == undefined || data[i].highlight == false)) {
                data[i].highlight = true;
                $(table.cell(i, colFinish).node()).addClass('red_cell');
                $(table.cell(i, colFinish + 2).node()).addClass('red_cell');
              }
              else if (!highlight && data[i].highlight == true) {
                data[i].highlight = false;
                $(table.cell(i, colFinish).node()).removeClass('red_cell');
                $(table.cell(i, colFinish + 2).node()).removeClass('red_cell');
              }
            }
          }

          // Highlight split times
          for (var sp = 0; sp < this.curClubSplits; sp++) {
            if (data[i].splits[sp] == undefined)
              continue;
            var changed = parseInt(data[i].splits[sp].changed);
            var highlight = (changed > 0 ? timeServer - changed < this.highTime : false);

            if (highlight && (data[i].splits[sp].highlight == undefined || data[i].splits[sp].highlight == false)) {
              data[i].splits[sp].highlight = true;
              $(table.cell(i, offset + sp).node()).addClass('red_cell');
            }
            else if (!highlight && data[i].splits[sp].highlight == true) {
              data[i].splits[sp].highlight = false;
              $(table.cell(i, offset + sp).node()).removeClass('red_cell');
            }
          }

          // Show elapsed times and differences to best time
          if ((data[i].status == 10 || data[i].status == 9) && data[i].start != "" && data[i].start > 0) {
            var elapsedTime = time - data[i].start;
            if (elapsedTime < -18 * 3600 * 100) // Time passed midnight (between 00:00 and 06:00)
              elapsedTime += 24 * 3600 * 100;
            if (elapsedTime >= 0) {

              table.cell(i, 0).data("<span class=\"pulsing\">◉</span>");
              var elapsedTimeStr = "<i>" + this.formatTime(elapsedTime, 0, false) + "</i>";
              elapsedTimeStr += " <span class=\"hideplace\">&numsp;<i>&#10072;..&#10072;</i></span>";
              table.cell(i, colFinish).data(elapsedTimeStr);

              // Find next split to reach (largest order)              
              var nextSplit = this.curClubSplits; // Default to finish
              for (let j = this.curClubSplits - 1; j >= 0; j--) {
                if (data[i].splits[j] != undefined && data[i].splits[j].time > 0)
                  break;
                if (data[i].splits[j] != undefined)
                  nextSplit = j;
              }

              // Insert predicted time to next split
              if (nextSplit == this.curClubSplits) // Finish
              {
                if (data[i].bestTime == undefined) // Get best time from timeplus 
                  data[i].bestTime = Math.abs(data[i].timeplus);
                if (data[i].bestTime > 0) {
                  var timeDiff = elapsedTime - data[i].bestTime;
                  var timeDiffStr = "<i>" + (timeDiff < 0 ? "-" : "+") + this.formatTime(Math.abs(timeDiff), 0, false) + "</i>";
                  table.cell(i, colFinish + 2).data(timeDiffStr);
                }
              }
              else {
                var bestTime = data[i].splits[nextSplit].besttime;
                var timeStr = "<i>";;
                if (bestTime > 0) {
                  var timeDiff = elapsedTime - bestTime;
                  timeStr += (timeDiff < 0 ? "-" : "+") + this.formatTime(Math.abs(timeDiff), 0, false) + "</i>";
                }
                else {
                  timeStr += this.formatTime(elapsedTime, 0, false) + "</i>";
                }
                timeStr += " <span class=\"hideplace\">&numsp;<i>&#10072;..&#10072;</i></span>";
                table.cell(i, offset + nextSplit).data(timeStr);
              }
            }
          }
        }
      }
      catch { }
      if (startTimer)
        this.updatePredictedTimeTimer = setTimeout(function () { _this.updateClubTimes(); }, 1000);
    }


    AjaxViewer.prototype.viewRelayResults = function (className) {
      var _this = this;
      this.stopResultView();
      this.resultView = null;
      if (this.animating) {
        this.curRelayView = className;
        this.curClassName = this.curClubName = this.curSplitView = null;
        window.location.hash = "relay::" + className;
        this.pendingNavigation = () => this.viewRelayResults(className);
        this.scheduleResultView(this.resultGeneration, 100, this.pendingNavigation);
        return;
      }
      if (this.Time4oServer && !this.activeClasses) {
        this.curRelayView = className;
        this.curClassName = this.curClubName = this.curSplitView = null;
        window.location.hash = "relay::" + className;
        this.pendingNavigation = () => this.viewRelayResults(className);
        return this.waitForResultClasses(this.pendingNavigation);
      }
      const generation = this.resultGeneration;
      this.inactiveTimer = 0;
      if (this.currentTable != null && DataTable.isDataTable('#' + this.resultsDiv)) {
        try {
          this.currentTable.destroy();
        }
        catch { }
      }
      $('#classColumnContent').removeClass('open').addClass('closed');
      $('#divResults').html('');
      $('#divLivelox').html('');
      $('#' + this.txtResetSorting).html('');
      this.curClubName = null;
      this.curClassName = null;
      this.curSplitView = null;
      this.curRelayView = className;
      $('#resultsHeader').html(this.resources["_LOADINGRESULTS"]);
      $('#openInNewWindowBtn').hide();

      var URLextra;
      if (this.Time4oServer) {
        var classId = this.activeClasses?.find(c => c.className === className).id;
        classId = classId.replace('.1', '.all');
        URLextra = "race/" + this.competitionId + "/entry?raceClassId=" + classId;
      }
      else {
        URLextra = "?comp=" + this.competitionId + "&unformattedTimes=true&method=getrelayresults&class=" + encodeURIComponent(className)
      }

      $.ajax({
        url: this.apiURL + URLextra,
        headers: {},
        dataType: "json",
        success: function (data, status, resp) {
          if (generation !== _this.resultGeneration)
            return;
          var expTime = false;
          try {
            if (_this.Time4oServer) {
              expTime = new Date(resp.getResponseHeader("date")).getTime() + _this.updateInterval;
              data = data || {};
              if (resp.status == 200)
                data.status = "OK";
              else
                data.status = "ERR";
              data.rt = _this.updateInterval / 1000;
            }
            else
              expTime = new Date(resp.getResponseHeader("expires")).getTime();
            _this.updateRelayResults(data, expTime, className);
          }
          catch { }
        }
      });
      window.location.hash = "relay::" + className;
    };


    AjaxViewer.prototype.updateRelayResults = function (data, expTime, className) {
      if (this.curRelayView == null)
        return;
      var _this = this;
      if (data.rt > 0)
        this.updateInterval = data.rt * 1000;
      $('#updateinterval').html("- ");
      $('#liveIndicator').html('');
      if (expTime) {
        var lastUpdate = new Date();
        lastUpdate.setTime(expTime - this.clubUpdateInterval + 1000);
        $('#lastupdate').html(new Date(lastUpdate).toLocaleTimeString());
      }
      if (data != null && data.status == "OK") {
        if (this.Time4oServer)
          data = this.Time4oRelayResultsToLiveres(data, className, this.activeClasses);
        if (data.className != null)
          $('#' + this.resultsHeaderDiv).html('<b>' + data.className + '</b>');
        if (data.legs != null && data.relayresults != null) {
          var legs = data.legs;
          var numberOfTeams = data.relayresults[0].results.length;
          var numberOfRunners = legs * numberOfTeams;
          $('#numberOfRunners').html(numberOfRunners);

          var teamresults = [];
          for (let leg = 1; leg <= legs; leg++) {
            var legResults = data.relayresults[leg - 1].results;
            for (let runner = 0; runner < legResults.length; runner++) {
              var br = "";
              var teamBib = (this.Time4oServer ? legResults[runner].bib : (-legResults[runner].bib / 100 | 0));
              var legTime;
              var legStatus;
              var legPlusTime;
              var legPlace;
              if (leg == 1) {
                var clubShort = legResults[runner].club;
                if (clubShort.length > _this.maxClubLength)
                  clubShort = _this.clubShort(clubShort);
                teamresults[teamBib] = {
                  names: "<b>" + clubShort + "</b><br>",
                  bib: "<b>" + teamBib + "</b><br>",
                  legTime: "<br>",
                  legPlace: "<br>",
                  legDiff: "<br>",
                  totTime: "",
                  totPlace: "<br>",
                  totDiff: "",
                  kmTime: "<br>",
                  lastPlace: legResults[runner].place,
                  lastDiff: legResults[runner].timeplus,
                  placeDiff: "<br>",
                  totGained: "<br>",
                  placeStr: "",
                  sort: []
                }
                legTime = legResults[runner].result;
                legStatus = legResults[runner].status;
                legPlusTime = legResults[runner].timeplus;
                legPlace = legResults[runner].place;
              }
              else {
                br = "<br>";
                legTime = legResults[runner].splits["999"];
                legStatus = legResults[runner].status;
                legPlusTime = legResults[runner].splits["999_timeplus"];
                legPlace = legResults[runner].splits["999_place"];

              }
              var kmTime = legResults[runner].pace;
              teamresults[teamBib].kmTime += br + ((kmTime > 0 && legStatus == 0) ? _this.formatTime(kmTime, 0) : "");

              var totStatus = legResults[runner].status;
              var totPlace = legResults[runner].place;
              var placeDiff = (totStatus == 0 && teamresults[teamBib].lastPlace > 0 ? legResults[runner].place - teamresults[teamBib].lastPlace : "");
              var totGained = Math.max(0, legResults[runner].timeplus) - teamresults[teamBib].lastDiff;
              teamresults[teamBib].lastPlace = legResults[runner].place;
              teamresults[teamBib].lastDiff = Math.max(0, legResults[runner].timeplus);

              var nameShort = legResults[runner].name;
              if (nameShort.length > _this.maxNameLength)
                nameShort = _this.nameShort(nameShort);

              teamresults[teamBib].names += br + nameShort;
              teamresults[teamBib].bib += br + leg;

              teamresults[teamBib].totTime += br + (totPlace == 1 ? "<span class=\"time1\">" : "<span>")
                + _this.formatTime(legResults[runner].result, legResults[runner].status, _this.showTenthOfSecond) + "</span>"
                + (totPlace == 1 ? "<span class=\"place1\">" : "<span class=\"place\">")
                + (legResults[runner].status == 0 ? (numberOfTeams >= 10 && totPlace < 10 ? "&numsp;" : "")
                  + "&numsp;&#10072;" + totPlace + "&#10072;" : "") + "</span>";
              teamresults[teamBib].totDiff += br + (totStatus == 0 ? (totPlace == 1 ? "<span class=\"time1\">" : "<span>")
                + "+" + _this.formatTime(Math.max(0, legResults[runner].timeplus), 0, _this.showTenthOfSecond) + "</span>" : "");
              teamresults[teamBib].placeDiff += br + (leg == 1 ? "" : (placeDiff < 0 ? "<span class=\"gained\">" : (placeDiff > 0 ? "<span class=\"lost\">+" : "<span>"))
                + placeDiff + "</span>");
              teamresults[teamBib].totGained += br + (leg > 1 && legStatus == 0 ? (totGained < 0 ? "<span class=\"gained\">-" : "<span class=\"lost\">+")
                + _this.formatTime(Math.abs(totGained), 0, _this.showTenthOfSecond) : "");

              teamresults[teamBib].legTime += br + (legPlace == 1 ? "<span class=\"time1\">" : "<span>")
                + _this.formatTime(legTime, legStatus, _this.showTenthOfSecond) + "</span>"
                + (legStatus == 0 ? (numberOfTeams >= 10 && legPlace < 10 ? "&numsp;" : "")
                  + (legPlace == 1 ? "<span class=\"place1\">" : "<span class=\"place\">")
                  + "&numsp;&#10072;" + legPlace + "&#10072;" : "") + "</span>";
              teamresults[teamBib].legDiff += br + (legStatus == 0 ? (legPlace == 1 ? "<span class=\"time1\">" : "<span>")
                + "+" + _this.formatTime(Math.max(0, legPlusTime), 0, _this.showTenthOfSecond) + "</span>" : "");

              if (legResults[runner].place == "-")
                teamresults[teamBib].sort[leg - 1] = 999999 + (leg == 1 ? teamBib : 0);
              else if (legResults[runner].place == "")
                teamresults[teamBib].sort[leg - 1] = 99999 + (leg == 1 ? teamBib : 0);
              else
                teamresults[teamBib].sort[leg - 1] = legResults[runner].place;

              if (leg == legs) {
                teamresults[teamBib].placeStr = "<b>" + legResults[runner].place + "</b>";
                teamresults[teamBib].totTime = "<b>" + _this.formatTime(legResults[runner].result, legResults[runner].status, _this.showTenthOfSecond)
                  + "</b><br>" + teamresults[teamBib].totTime;
                teamresults[teamBib].totDiff = "<b>" + (legResults[runner].status == 0 ? "+"
                  + _this.formatTime(Math.max(0, legResults[runner].timeplus), 0, _this.showTenthOfSecond) : "")
                  + "</b><br>" + teamresults[teamBib].totDiff;
              }
            };
          };

          teamresults = teamresults.filter(Boolean);

          var columns = Array();
          var col = 0;
          var sorting = [];
          for (let leg = 1; leg <= legs; leg++) {
            sorting.unshift([col, "asc"]);
            columns.push({
              title: "sort", visible: false, data: "sort", targets: [col++], render: function (data, type, row, meta) {
                leg = meta.col;
                return row.sort[leg];
              }
            });
          }
          columns.push({ title: "#", className: "dt-right", orderable: false, targets: [col++], data: "placeStr" });
          columns.push({ title: "&#8470", className: "dt-right", orderable: false, targets: [col++], data: "bib" });
          columns.push({ title: this.resources["_NAME"], className: "dt-left", orderable: false, targets: [col++], data: "names" });
          columns.push({ title: "Total", className: "dt-right", orderable: false, targets: [col++], data: "totTime" });
          columns.push({ title: "", className: "dt-right", orderable: false, targets: [col++], data: "totDiff" });
          columns.push({ title: "", className: "dt-right", orderable: false, targets: [col++], data: "placeDiff" });
          columns.push({ title: "±Tet", className: "dt-right", orderable: false, targets: [col++], data: "totGained" });
          columns.push({ title: "Etappe", className: "dt-right", orderable: false, targets: [col++], data: "legTime" });
          columns.push({ title: "", className: "dt-right", orderable: false, targets: [col++], data: "legDiff" });
          columns.push({ title: "m/km", className: "dt-right", orderable: false, targets: [col++], data: "kmTime" });

          this.currentTable = $('#' + this.resultsDiv).DataTable({
            ...(!this.fixedTable && { scrollY: this.calculateScrollY() + 'px', scrollCollapse: true }),
            fixedColumns: { leftColumns: 3 },
            scrollX: true,
            paging: false,
            lengthChange: false,
            searching: false,
            info: false,
            data: teamresults,
            order: sorting,
            columnDefs: columns,
            destroy: true
          });
          if (!this.fixedTable)
            this.updateScrollY();
        };
      };
    };


    AjaxViewer.prototype.resetSorting = function () {
      if (this.curClubName != null) {
        this.currentTable.order([1, 'asc'], [7, 'asc'], [5, 'asc']).draw();
      }
      else {
        var idxCol = 1;
        this.currentTable.columns().every(function (idx) {
          var column = this;
          if (column.header().textContent == "VP") {
            idxCol = idx;
          }
        });
        this.currentTable.order([idxCol, 'asc']).draw();
      }
      var link = "";
      if (this.curSplitView != null)
        link = "<a href=\"javascript:LiveResults.Instance.chooseClass('" + this.curSplitView[0].replace('\'', '\\\'') + "')\">&#5130; Resultater</a>";
      else if (this.curClassName != null && this.showEcardTimes) {
        var courses = this.courses[this.curClassName];
        if (courses != undefined && courses.length > 0)
          link = this.splitTimesLink(this.curClassName, courses);
      }
      $("#" + this.txtResetSorting).html(link);
    };


    //Make link for split times
    AjaxViewer.prototype.splitTimesLink = function (className, courses) {
      var link;
      if (courses.length == 1)
        link = "<a href=\"javascript:LiveResults.Instance.viewSplitTimeResults('" + className + "'," + courses[0] + ");\">Strekktider &#5125;</a>";
      else {
        link = "<button onclick=\"res.showCourses()\" class=\"dropbtn\">Strekktider &#5125;</button><div id=\"myDropdown\" class=\"dropdown-content\">";
        link += "<a href=\"javascript:LiveResults.Instance.viewSplitTimeResults('" + className + "',-1);\">Felles poster</a>";
        for (i = 0; i < courses.length; i++) {
          let courseName = this.courseNames.find(course => course.No === courses[i]);
          if (courseName) {
            link += "<a href=\"javascript:LiveResults.Instance.viewSplitTimeResults('" + className + "'," + courses[i] + ");\">" + courseName.Name + "</a>";
          }
        }
        link += "</div>";
      }
      return link;
    };


    AjaxViewer.prototype.viewSplitTimeResults = function (className, course) {
      if (!this.showEcardTimes)
        return
      var _this = this;
      this.stopResultView();
      this.resultView = null;
      if (this.animating) {
        this.curSplitView = [className, course];
        this.curClassName = this.curClubName = this.curRelayView = null;
        window.location.hash = "splits::" + className + "::course::" + course;
        this.pendingNavigation = () => this.viewSplitTimeResults(className, course);
        this.scheduleResultView(this.resultGeneration, 100, this.pendingNavigation);
        return;
      }
      const generation = this.resultGeneration;
      if (this.currentTable != null && DataTable.isDataTable('#' + this.resultsDiv)) {
        try {
          this.currentTable.destroy();
        }
        catch { }
      }
      $('#divResults').html('');

      var classLink = className.replace('\'', '\\\'');
      if (classLink == "AllClasses")
        classLink = "course::" + course;
      var link = "<a href=\"javascript:LiveResults.Instance.chooseClass('" + classLink + "')\">&#5130; Resultater</a>";
      var courses = this.courses[className];
      if (courses != undefined && courses.length > 1)
        link += " " + this.splitTimesLink(className, courses);
      link += " <a href=\"javascript:LiveResults.Instance.openHStrekk()\">HStrekk &#5125;</a>";
      $('#' + this.txtResetSorting).html(link);

      this.curClubName = null;
      this.curClassName = null;
      this.curSplitView = [className, course];
      this.curRelayView = null;
      $('#openInNewWindowBtn').hide();

      var splitTimescompID = (this.Time4oServer ? this.LiveResID : this.competitionId);
      $.ajax({
        url: (this.Time4oServer ? this.splitApiURL : this.apiURL),
        data: "comp=" + splitTimescompID + "&method=getclasscoursesplits&class="
          + encodeURIComponent(className) + "&course=" + course,
        dataType: "json",
        success: function (data, status, resp) {
          if (generation !== _this.resultGeneration)
            return;
          var expTime = new Date();
          expTime.setTime(new Date(resp.getResponseHeader("expires")).getTime());
          _this.updateSplitTimeResults(data, course, expTime);
        }
      });
      window.location.hash = "splits::" + className + "::course::" + course;
    };


    AjaxViewer.prototype.updateSplitTimeResults = function (data, course, expTime) {
      if (this.curSplitView == null)
        return;
      this.curSplitData = data;
      var _this = this;
      var updateInterval = 0;
      if (data.rt > 0)
        updateInterval = data.rt * 1000;
      $('#updateinterval').html("- ");
      $('#liveIndicator').html('');
      if (expTime) {
        var lastUpdate = new Date();
        lastUpdate.setTime(expTime - updateInterval + 1000);
        $('#lastupdate').html(new Date(lastUpdate).toLocaleTimeString());
      }
      if (data == null || data.status != "OK")
        $('#numberOfRunners').html('<span style=\"font-weight:bold; font-size: 2em\">Strekktider mangler.</span>');
      else {
        if (data.className != null) {
          var courseName = "";
          if (course == -1)
            courseName = "Felles poster";
          else if (course > 0 && _this.courseNames.length > 0)
            courseName = _this.courseNames.find(item => item.No === Number(course)).Name;
          $('#' + this.resultsHeaderDiv).html('<b>' + data.className + '</b>&nbsp;&nbsp;<small>' + courseName + '</small>');
        }
        if (data.results != null) {
          $.each(data.results, function (idx, res) {
            res.placeSortable = res.place;
            if (res.place == "-")
              res.placeSortable = 999999;
            if (res.place == "F")
              res.placeSortable = 0;
          });
          this.curClassNumberOfRunners = data.results.length;
          $('#numberOfRunners').html(_this.curClassNumberOfRunners);
          if (this.curClassNumberOfRunners > 0) {
            //if (course>0)
            this.splitAnalyze(data.results);
            var columns = Array();
            var col = 0;
            columns.push({ title: "#", className: "dt-right", orderData: [1], targets: [col++], data: "place" });
            columns.push({
              title: "placeSortable", visible: false, data: "placeSortable", targets: [col++], render: function (data, type, row) {
                if (type == "sort")
                  return row.placeSortable;
                else
                  return data;
              }
            });

            columns.push({
              title: this.resources["_NAME"] + "<br>" + this.resources["_CLUB"],
              className: "dt-left",
              orderable: false,
              targets: [col++],
              data: "club",
              width: null,
              render: function (data, type, row) {
                var param = row.club;
                var clubShort = row.club;
                if (param && param.length > 0)
                  param = param.replace('\'', '\\\'');
                if (clubShort.length > _this.maxClubLength)
                  clubShort = _this.clubShort(clubShort);
                var link = "<a class=\"club\" href=\"javascript:LiveResults.Instance.viewClubResults('" + param + "')\">" + clubShort + "</a>";
                return (row.name.length > _this.maxNameLength ? _this.nameShort(row.name) : row.name) + "<br>" + link;
              }
            });

            columns.push({
              title: "tid<br>m/km",
              className: "dt-right",
              orderable: false,
              targets: [col++],
              data: "result",
              width: null,
              render: function (data, type, row) {
                var ret = _this.formatTime(row.result, row.status);
                if (row.status == 0 && row.pace > 0)
                  ret += "<br>" + _this.formatTime(row.pace, 0);
                return ret;
              }
            });

            if (data.splitcontrols != null && data.splitcontrols.length > 1) {
              for (var i = 0; i < data.splitcontrols.length; i++) {
                var code = data.splitcontrols[i];
                var title = "";
                if (course == -1) { // Common controls
                  var codePre = (i > 0 ? data.splitcontrols[i - 1] : 0);
                  if (i == 0)
                    title = "S-" + code;
                  else if (code == 999)
                    title = codePre + "-" + _this.resources["_CONTROLFINISH"];
                  else
                    title = codePre + "-" + code;
                }
                else {
                  if (i == 0)
                    title = "S-1<br>(" + code + ")";
                  else if (code == 999)
                    title = i + "-" + _this.resources["_CONTROLFINISH"];
                  else
                    title = i + "-" + (i + 1) + "<br>(" + code + ")";
                }

                columns.push({
                  title: title,
                  visible: true,
                  className: "dt-right",
                  orderable: true,
                  type: "numeric",
                  orderData: [col],
                  targets: [col],
                  data: "result",
                  render: function (data, type, row, meta) {
                    var no = meta.col - 4;
                    var last = (no == (row.split_place.length - 1));
                    if (type == "sort") {
                      if (row.split_place[no] > 0)
                        return row.split_place[no];
                      else
                        return 9999;
                    }
                    else {
                      var txt = "";
                      var place = "";
                      var passPlace = row.pass_place[no];
                      var passTime = row.pass_time[no];
                      var passPlus = row.pass_plus[no]
                      var splitPlace = row.split_place[no];
                      var splitTime = row.split_time[no];
                      var splitPlus = row.split_plus[no];
                      var splitMiss = (row.split_miss != undefined ? row.split_miss[no] : false);
                      var splitLost = (row.split_lost != undefined ? row.split_lost[no] : 0);

                      // First line
                      if (passTime > 0 || last) {
                        if (passPlace == 1) {
                          place += "<span class=\"place1\"> ";
                          txt += "<span class=\"time1\">";
                        }
                        else if (passPlace == 2 || passPlace == 3) {
                          place += "<span class=\"place23\"> ";
                          txt += "<span class=\"time23\">";
                        }
                        else {
                          place += "<span class=\"place\"> ";
                          txt += "<span>";
                        }
                        if (_this.curClassNumberOfRunners >= 10 && passPlace < 10)
                          place += "&numsp;"
                        place += "&#10072;" + (passPlace > 0 ? passPlace : "-") + "&#10072</span>";

                        var passTimeStr;
                        if (last)
                          passTimeStr = _this.formatTime(row.result, ((row.result != row.dbid && row.status == 13) ? 0 : row.status), false);
                        else
                          passTimeStr = _this.formatTime(passTime * 100, 0, false);

                        txt += "<div class=\"tooltip\">" + passTimeStr + place;
                        txt += "<span class=\"tooltiptext\">+" + _this.formatTime(passPlus * 100, 0, false) + "</span></div>";
                        txt += "</span>";
                      }
                      // Second line
                      if (splitTime > 0) {
                        txt += "<br>";
                        place = "";
                        if (splitMiss)
                          txt += "<div class = \"splitMiss\">";
                        if (splitPlace == 1) {
                          place += "<span class=\"place1\"> ";
                          txt += "<span class=\"time1\">";
                        }
                        else if (splitPlace == 2 || splitPlace == 3) {
                          place += "<span class=\"place23\"> ";
                          txt += "<span class=\"time23\">";
                        }
                        else {
                          place += "<span class=\"place\"> ";
                          txt += "<span>";
                        }
                        if (_this.curClassNumberOfRunners >= 10 && splitPlace < 10)
                          place += "&numsp;"
                        place += "&#10072;" + (splitPlace > 0 ? splitPlace : "-") + "&#10072;</span>";
                        txt += "<div class=\"tooltip\">" + _this.formatTime(splitTime * 100, 0, false) + place;
                        var tooltext = "<span class=\"tooltiptext\">+" + _this.formatTime(splitPlus * 100, 0, false);
                        if (splitMiss)
                          tooltext += "<br>Bom: " + _this.formatTime(splitLost * 100, 0, false);
                        tooltext += "</span></div>";
                        txt += tooltext;
                        txt += "</span>";
                      }
                      if (splitMiss)
                        txt += "</span>";
                    };
                    return txt;
                  }
                });
                col++;
              };
            };

            this.currentTable = $('#' + this.resultsDiv).DataTable({
              ...(!this.fixedTable && { scrollY: this.calculateScrollY() + 'px', scrollCollapse: true }),
              fixedColumns: { leftColumns: 2 },
              scrollX: true,
              paging: false,
              lengthChange: false,
              searching: false,
              info: false,
              data: data.results,
              order: [[1, "asc"]],
              columnDefs: columns,
              destroy: true,
              preDrawCallback: function (settings) {
                var api = new $.fn.dataTable.Api(settings);
                if (api.order()[0] != undefined && api.order()[0][0] !== 1)
                  $("#" + _this.txtResetSorting).html("&nbsp;&nbsp;<a href=\"javascript:LiveResults.Instance.resetSorting()\">&#8635;" + _this.resources["_RESETTODEFAULT"] + "</a>");
              }
            });
            if (!this.fixedTable)
              this.updateScrollY();
          }
        }
      }
    };


    AjaxViewer.prototype.splitAnalyze = function (splitResults) {
      if (splitResults.length === 0 || splitResults[0].split_time == undefined)
        return;
      var nRunners = splitResults.length;
      var nSplits = splitResults[0].split_time.length;
      const bestFrac = 0.25; // Best time fraction
      const missFrac = 1.2;  // Criteria for miss indication
      const missMin = 20;    // Minimum number of seconds for a miss indication

      // Calc best times
      var bestTimes = Array(nSplits).fill(-1);
      for (var split = 0; split < nSplits; split++) {
        var times = Array();
        for (var runner = 0; runner < nRunners; runner++) {
          if (splitResults[runner].split_time[split] > 0)
            times.push(splitResults[runner].split_time[split]);
        }
        var nTimes = times.length;
        if (nTimes > 0) {
          times.sort(function (a, b) { return a - b });
          var nBest = nTimes * bestFrac;
          var sumTimes = 0;
          var nBestLast = Math.floor(nBest);
          for (var i = 0; i <= nBestLast; i++)
            sumTimes += (i == nBestLast ? nBest - nBestLast : 1) * times[i];
          bestTimes[split] = sumTimes / nBest;
        }
      }

      // Calc time fractions, misses and lost time
      for (var runner = 0; runner < nRunners; runner++) {
        var frac = Array();
        var fracNom = 0;  // Nominal fraction (median)
        var fracTop = 0;  // Average fraction, up to the mid value
        var nFracTop = 0; // Average top fractions

        splitResults[runner].split_miss = Array(nSplits).fill(false);
        splitResults[runner].split_lost = Array(nSplits).fill(0);

        for (var split = 0; split < nSplits; split++) {
          var time = splitResults[runner].split_time[split];
          if (time > 0)
            frac.push(bestTimes[split] / time);
        }
        var nFrac = frac.length;
        if (nFrac == 0)
          continue;
        frac.sort(function (a, b) { return b - a });
        if (nFrac == 1) {
          fracNom = frac[0];
          nFracTop = 1;
        }
        else if (nFrac % 2 == 0) // Even number
        {
          fracNom = (frac[nFrac / 2 - 1] + frac[nFrac / 2]) / 2;
          nFracTop = nFrac / 2;
        }
        else // Odd number
        {
          fracNom = frac[(nFrac - 1) / 2];
          nFracTop = (nFrac - 1) / 2 + 1;
        }
        var fracTopSum = 0;
        for (var i = 0; i < nFracTop; i++)
          fracTopSum += frac[i];
        fracTop = fracTopSum / nFracTop;

        for (var split = 0; split < nSplits; split++) {
          var time = splitResults[runner].split_time[split];
          if (time > 0) {
            var nomTime = bestTimes[split] / fracNom;
            var missLim = nomTime * missFrac;
            if (time > missLim && (time - nomTime) > missMin) {
              splitResults[runner].split_miss[split] = true;
              splitResults[runner].split_lost[split] = time - bestTimes[split] / fracTop;
            }
          }
        }
      }
    }


    AjaxViewer.prototype.showCourses = function () {
      document.getElementById('myDropdown').classList.toggle("show");
    };


    AjaxViewer.prototype.openHStrekk = function () {
      var data = this.curSplitData;
      if (!data || data.status != "OK" || !data.results || data.results.length == 0)
        return;

      var validResults = data.results.filter(function (r) {
        return r.status == 0 && r.split_time && r.split_time.indexOf(-1) == -1;
      });
      if (validResults.length == 0)
        return;

      var IN_DATA = {
        title: data.className,
        mode: ["Startanimasjon", "Fellesanimasjon", "Vinner", "Bestestrekk", "Hvem møtte jeg"],
        nLegs: data.splitcontrols.length,
        legs: null,
        posts: null,
        names: validResults.map(function (r) { return r.name; }),
        clubs: validResults.map(function (r) { return r.club; }),
        splits: validResults.map(function (r) { return r.split_time.map(function (t) { return t; }); }),
        starts: validResults.map(function (r) { return r.starttime / 100; }),
        forks: null
      };

      strekk(IN_DATA);
    };

    AjaxViewer.prototype.medianFrac = function (arr, fraction = 0) {
      // Sort values and return the average of values around the mid point
      // The number of values is determined by the fraction parameter (0-1)
      // fraction = 0 returns the median
      var length = arr.length;
      if (length == 0 || fraction < 0 || fraction > 1)
        return null;
      if (length == 1)
        return arr[0];
      var nums = arr.sort((a, b) => a - b);
      var nValues = Math.max(1, fraction * length);
      var min = length / 2 - nValues / 2;
      var max = length / 2 + nValues / 2;
      var indMin = Math.floor(min);
      var indMax = Math.floor(max);
      var sumVal = 0;
      for (var i = indMin; i <= indMax; i++) {
        if (i == indMin)
          sumVal += (indMin + 1 - min) * nums[i];
        else if (i == indMax)
          sumVal += (max - indMax) * nums[i];
        else
          sumVal += nums[i];
      }
      return sumVal / nValues;
    };


    // ReSharper disable once InconsistentNaming
    AjaxViewer.VERSION = "2016-08-01";
    return AjaxViewer;
  }());

  LiveResults.AjaxViewer = AjaxViewer;
})(LiveResults || (LiveResults = {}));

Date.prototype.stdTimezoneOffset = function () {
  var jan = new Date(this.getFullYear(), 0, 1);
  var jul = new Date(this.getFullYear(), 6, 1);
  return Math.max(jan.getTimezoneOffset(), jul.getTimezoneOffset());
};

Date.prototype.dst = function () {
  return this.getTimezoneOffset() < this.stdTimezoneOffset();
};
<?php
date_default_timezone_set("Europe/Oslo");
header('Content-Type: text/html; charset=utf-8');

$lang = $_GET['lang'] ?? "no";
if (!is_string($lang) || !preg_match('/\A[a-z]{2}\z/', $lang) || !is_file(__DIR__ . "/templates/emmalang_$lang.php")) {
  http_response_code(400);
  exit("Invalid language.");
}
$isEmmaComp = isset($_GET['emma']);
$isTime4oComp = isset($_GET['time4o']);
$isLiveResComp = (!$isEmmaComp && !$isTime4oComp);
$isSpeaker = !$isEmmaComp && isset($_GET['speaker']);
$compID = $_GET['comp'] ?? null;
if (!is_string($compID) || ($isLiveResComp
    ? !preg_match('/\A[0-9]+\z/', $compID) || (int)$compID > 2147483647
    : !preg_match('/\A[A-Za-z0-9_-]+\z/', $compID))) {
  http_response_code(400);
  exit("Invalid competition ID.");
}
if ((isset($_GET['class']) && !is_string($_GET['class'])) || (isset($_GET['club']) && !is_string($_GET['club']))) {
  http_response_code(400);
  exit("Invalid class or club.");
}
$Time4oID = "";
$LiveResID = "";
$timeZone = "Europe/Oslo";

include_once("templates/emmalang_en.php");
include_once("templates/emmalang_$lang.php");
include_once("templates/datatablesURL.php");
include_once("templates/config.php");

$isLocal = ($_SERVER['HTTP_HOST'] == 'localhost' || $_SERVER['SERVER_NAME'] == 'localhost');

if ($isEmmaComp) {
  $url = "https://api.orienteering.services/competitions/" . rawurlencode($compID);
  $json = file_get_contents($url);
  $currentComp = $json === false ? null : json_decode($json, true);
  if (!isset($currentComp["name"], $currentComp["date"], $currentComp["organizer"], $currentComp["timediff"])) {
    http_response_code(502);
    exit("Unable to load Emma competition information.");
  }
  $compName = $currentComp["name"];
  $compDate = $currentComp["date"];
  $eventTimeZoneDiff = (int)$currentComp["timediff"];
  $timeZone = !empty($currentComp["timezone"]) ? $currentComp["timezone"] : getTimeZone($eventTimeZoneDiff);
  $organizer = $currentComp["organizer"];
  $showInfo = false;
  $showEcardTimes = false;
  $showTimesInSprint = false;
  $showCourseResults = false;
  $isMultiDayEvent = "false";
  $showTenths = false;
  $highTime = false;
  $rankedStartlist = false;
  $qualLimits = "";
  $qualClasses = "";
  $infoText = "";
  $liveloxid = 0;
  $indexRef = "index.php?emma&lang=" . $lang;
  $CHARSET = 'utf-8';
} else if ($isTime4oComp) {
  $url = "https://center.time4o.com/api/v1/race/" . rawurlencode($compID);
  $json = file_get_contents($url);
  $data = json_decode($json, true);
  $currentComp = $data["data"];
  $compName = $currentComp["title"];
  $compDate = $currentComp["date"];
  $organizer = $currentComp["event"]["organisers"][0]["name"] ?? "";
  $timeZone = $currentComp["event"]["timezone"] ?? "Europe/Oslo";
  $eventTimeZoneDiff = 0;
  $showInfo = false;
  $showEcardTimes = false;
  $showTimesInSprint = false;
  $showCourseResults = false;
  $isMultiDayEvent = "false";
  $showTenths = false;
  $highTime = 60;
  $rankedStartlist = false;
  $qualLimits = "";
  $qualClasses = "";
  $infoText = "";
  $liveloxid = 0;
  $indexRef = "index.php?lang=" . $lang;
  $CHARSET = 'utf-8';
} else { // LiveRes competition
  include_once("templates/classEmma.class.php");
  $currentComp = new Emma($compID);
  $compName = $currentComp->CompName();
  $compDate = $currentComp->CompDate();
  $eventTimeZoneDiff = $currentComp->TimeZoneDiff();
  $timeZone = getTimeZone($eventTimeZoneDiff);
  $organizer = $currentComp->Organizer();
  $showInfo = $currentComp->ShowInfo();
  $showEcardTimes = $currentComp->ShowEcardTimes();
  $showTimesInSprint = $currentComp->ShowTimesInSprint();
  $showCourseResults = $currentComp->ShowCourseResults();
  $isMultiDayEvent = ($currentComp->IsMultiDayEvent() ? "true" : "false");
  $showTenths = $currentComp->ShowTenthOfSeconds();
  $highTime = $currentComp->HighTime();
  $rankedStartlist = $currentComp->RankedStartList();
  $qualLimits = $currentComp->QualLimits();
  $qualClasses = $currentComp->QualClasses();
  $infoText = $currentComp->InfoText();
  $liveloxid = $currentComp->LiveloxId();
  $Time4oID = $currentComp->Time4oID();
  $LiveResID = $compID;
  $indexRef = "index.php?lang=" . $lang;
  if ($Time4oID != "") {
    $isTime4oComp = true;
    $compID = $Time4oID;
  }
}

function getTimeZone(int $diff): string
{
  return match ($diff) {
    -13 => "Etc/GMT+12",          // UTC-12
    -12 => "Pacific/Pago_Pago",   // UTC-11
    -11 => "Pacific/Honolulu",    // UTC-10
    -10 => "America/Anchorage",   // UTC-9
    -9  => "America/Los_Angeles", // UTC-8
    -8  => "America/Denver",      // UTC-7
    -7  => "America/Chicago",     // UTC-6
    -6  => "America/New_York",    // UTC-5
    -5  => "America/Halifax",     // UTC-4
    -4  => "America/Sao_Paulo",   // UTC-3
    -3  => "America/Noronha",     // UTC-2
    -2  => "Atlantic/Azores",     // UTC-1
    -1  => "Europe/London",       // UTC+0
    0   => "Europe/Oslo",         // UTC+1 (CET)
    1   => "Europe/Helsinki",     // UTC+2
    2   => "Europe/Moscow",       // UTC+3
    3   => "Asia/Dubai",          // UTC+4
    4   => "Asia/Karachi",        // UTC+5
    5   => "Asia/Dhaka",          // UTC+6
    6   => "Asia/Bangkok",        // UTC+7
    7   => "Asia/Shanghai",       // UTC+8
    8   => "Asia/Tokyo",          // UTC+9
    9   => "Australia/Sydney",    // UTC+10
    10  => "Pacific/Guadalcanal", // UTC+11
    11  => "Pacific/Auckland",    // UTC+12
    default => "Europe/Oslo",
  };
}

function getCompImage(string $LiveResID, string $organizer, bool $isTime4oComp)
{
  if (in_array($LiveResID, array("10098", "10099", "10100", "10101", "10473", "10474", "10475", "10476")))  return "images/SG.png";
  if (in_array($LiveResID, array("10118", "10119", "10120", "10121")))  return "images/NM2021.jpg";
  if (in_array($LiveResID, array("10215")))  return "images/Skien.png";
  if (in_array($LiveResID, array("10532", "10533", "10534", "10535"))) return "images/HL2023.png";
  if (in_array($LiveResID, array("10606")))  return "images/Blodslitet.jpg";
  if (in_array($LiveResID, array("10836", "10837", "10838")))  return "images/HL_logo_200.png";
  if (in_array($LiveResID, array("11140", "11141", "11142", "11143")))  return "images/nmuka25.jpg";
  if (in_array($LiveResID, array("11358", "11359")))  return "images/midt_norsk_26.jpg";
  if (in_array($LiveResID, array("11354", "11355", "11356", "11357")))  return "images/NMuka_2026.jpg";
  $org = strtolower($organizer);
  if (str_contains($org, "larvik"))              return "images/larvikok.png";
  if (str_contains($org, "freidig/wing/malvik")) return "images/NM2020.png";
  if (str_contains($org, "freidig"))             return "images/Freidig60.png";
  if (str_contains($org, "porsgrunn"))           return "images/POL.png";
  if (str_contains($org, "wing"))                return "images/Wing.png";
  if (str_contains($org, "byåsen"))              return "images/BIL.png";
  if (str_contains($org, "røros"))               return "images/roros.png";
  if (str_contains($org, "eiker"))               return "images/Eiker.png";
  if (str_contains($org, "stokke"))              return "images/stokke.png";
  if (str_contains($org, "skien"))               return "images/Skien.png";
  if (str_contains($org, "byaasen skiklub"))     return "images/BSK.png";
  if (str_contains($org, "kristiansand"))        return "images/KOK_60.jpg";
  if (str_contains($org, "moss"))                return "images/OKMoss.png";
  if (str_contains($org, "halden"))              return "images/haldensk.png";
  if (str_contains($org, "indre østfold"))       return "images/indereook.jpg";
  if (str_contains($org, "bækkelagets"))         return "images/bakkelaget.png";
  if (str_contains($org, "trøsken"))             return "images/trosken.png";
  if (str_contains($org, "lillomarka"))          return "images/lillomarka.png";
  return $isTime4oComp ? "images/time4o.svg" : "images/LiveRes60.png";
}
$image = getCompImage($LiveResID, $organizer, $isTime4oComp);

$singleClass = "";
$isSingleClass = isset($_GET['class']);
if ($isSingleClass)
  $singleClass = $_GET['class'];

$singleClub = "";
$isSingleClub = isset($_GET['club']);
if ($isSingleClub)
  $singleClub = rawurldecode($_GET['club']);

$showLastPassings = !($isTime4oComp || $isSingleClass || $isSingleClub) || (isset($_GET['showLastPassings']) && $_GET['showLastPassings'] == "true");

echo ("<?xml version=\"1.0\" encoding=\"$CHARSET\" ?>\n");
?>
<!DOCTYPE HTML>
<html>

<head>
  <title><?= $_TITLE ?> :: <?= $compName ?> [<?= $compDate ?>]</title>

  <META HTTP-EQUIV="expires" CONTENT="-1">
  <meta http-equiv="Content-Type" content="text/html;charset=<?= $CHARSET ?>">

  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="theme-color" content="#555555">
  <!-- link rel="stylesheet" href="css/font-awesome/6.6.0/css/all.min.css" -->
  <link rel="stylesheet" href="<?= $DataTablesURL ?>datatables.min.css">
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&display=swap">
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.6.0/css/all.min.css">
  <link rel="stylesheet" href="css/style-liveres.css?v=20260830">
  <script src="<?= $DataTablesURL ?>datatables.min.js"></script>
  <script language="javascript" type="text/javascript" src="js/liveresults.js?v=20261201-5"></script>
  <script language="javascript" type="text/javascript" src="js/liveresults.common.js?v=20260910"></script>
  <?php if ($isTime4oComp) { ?>
    <script language="javascript" type="text/javascript" src="js/liveresults.time4o.js?v=20261201-5"></script>
  <?php } ?>
  <script src="js/liveresults.source.js?v=20261201-6"></script>
  <script language="javascript" type="text/javascript" src="js/FileSaver.js"></script>
  <script type="module" src="https://hstrekk.ru-stad.name/hstrekk.js"></script>
  <?php if (SiteConfig::$fathom_site_id) { ?>
    <script src="https://cdn.usefathom.com/script.js" data-site="<?= htmlspecialchars(SiteConfig::$fathom_site_id) ?>" defer></script>
    <script>
      window.addEventListener('load', function() {
        if (typeof fathom !== 'undefined') {
          fathom.trackEvent(<?= json_encode("$compName [$compID]", JSON_HEX_TAG | JSON_INVALID_UTF8_SUBSTITUTE) ?>);
        };
      });
    </script>
  <?php } ?>
  <?php if ($isSpeaker) { ?>
    <script language="javascript" type="text/javascript" src="//widget.time.is/t.js"></script>
  <?php } ?>

  <script language="javascript" type="text/javascript">
    var res = null;
    var Resources = {
      _TITLE: "<?= $_TITLE ?>",
      _CHOOSECMP: "<?= $_CHOOSECMP ?>",
      _AUTOUPDATE: "<?= $_AUTOUPDATE ?>",
      _LASTPASSINGS: "<?= $_LASTPASSINGS ?>",
      _LASTPASSFINISHED: "<?= $_LASTPASSFINISHED ?>",
      _LASTPASSPASSED: "<?= $_LASTPASSPASSED ?>",
      _LASTPASSWITHTIME: "<?= $_LASTPASSWITHTIME ?>",
      _CHOOSECLASS: "<?= $_CHOOSECLASS ?>",
      _NOCLASSESYET: "<?= $_NOCLASSESYET ?>",
      _CONTROLFINISH: "<?= $_CONTROLFINISH ?>",
      _NAME: "<?= $_NAME ?>",
      _CLUB: "<?= $_CLUB ?>",
      _TIME: "<?= $_TIME ?>",
      _NOCLASSCHOSEN: "<?= $_NOCLASSCHOSEN ?>",
      _HELPREDRESULTS: "<?= $_HELPREDRESULTS ?>",
      _NOTICE: "<?= $_NOTICE ?>",
      _STATUSDNS: "<?= $_STATUSDNS ?>",
      _STATUSDNF: "<?= $_STATUSDNF ?>",
      _STATUSWO: "<?= $_STATUSWO ?>",
      _STATUSMOVEDUP: "<?= $_STATUSMOVEDUP ?>",
      _STATUSNOTSTARTED: "<?= $_STATUSNOTSTARTED ?>",
      _STATUSOK: "<?= $_STATUSOK ?>",
      _STATUSMP: "<?= $_STATUSMP ?>",
      _STATUSDSQ: "<?= $_STATUSDSQ ?>",
      _STATUSOT: "<?= $_STATUSOT ?>",
      _STATUSNC: "<?= $_STATUSNC ?>",
      _FIRSTPAGECHOOSE: "<?= $_FIRSTPAGECHOOSE ?>",
      _FIRSTPAGEARCHIVE: "<?= $_FIRSTPAGEARCHIVE ?>",
      _LOADINGRESULTS: "<?= $_LOADINGRESULTS ?>",
      _RESULTSLOADFAILED: "<?= $_RESULTSLOADFAILED ?>",
      _RESULTSUPDATEFAILED: "<?= $_RESULTSUPDATEFAILED ?>",
      _UPDATEERROR: "<?= $_UPDATEERROR ?>",
      _ON: "<?= $_ON ?>",
      _OFF: "<?= $_OFF ?>",
      _TEXTSIZE: "<?= $_TEXTSIZE ?>",
      _LARGER: "<?= $_LARGER ?>",
      _SMALLER: "<?= $_SMALLER ?>",
      _OPENINNEW: "<?= $_OPENINNEW ?>",
      _FORORGANIZERS: "<?= $_FORORGANIZERS ?>",
      _FORDEVELOPERS: "<?= $_FORDEVELOPERS ?>",
      _RESETTODEFAULT: "<?= $_RESETTODEFAULT ?>",
      _OPENINNEWWINDOW: "<?= $_OPENINNEWWINDOW ?>",
      _INSTRUCTIONSHELP: "<?= $_INSTRUCTIONSHELP ?>",
      _LOADINGCLASSES: "<?= $_LOADINGCLASSES ?>",
      _START: "<?= $_START ?>",
      _TOTAL: "<?= $_TOTAL ?>",
      _CLASS: "<?= $_CLASS ?>",
      _FREESTART: "<?= $_FREESTART ?>",
      _STATUSNOTSHOWN: "<?= $_STATUSNOTSHOWN ?>",
      _NEWSTATUS: "<?= $_NEWSTATUS ?>",
      _LASTPASSWITHSTATUS: "<?= $_LASTPASSWITHSTATUS ?>"
    };

    var runnerStatus = Array();
    runnerStatus[0] = "<?= $_STATUSOK ?>";
    runnerStatus[1] = "<?= $_STATUSDNS ?>";
    runnerStatus[2] = "<?= $_STATUSDNF ?>";
    runnerStatus[3] = "<?= $_STATUSMP ?>";
    runnerStatus[4] = "<?= $_STATUSDSQ ?>";
    runnerStatus[5] = "<?= $_STATUSOT ?>";
    runnerStatus[6] = "<?= $_STATUSNC ?>";
    runnerStatus[9] = "";
    runnerStatus[10] = "";
    runnerStatus[11] = "<?= $_STATUSWO ?>";
    runnerStatus[12] = "<?= $_STATUSMOVEDUP ?>";
    runnerStatus[13] = "<?= $_STATUSFINISHED ?>";

    var topBar = false;

    $(document).ready(function() {
      <?php if ($isSpeaker) { ?>
        try {
          time_is_widget.init({
            Oslo_z71e: {}
          });
        } catch (error) {}
      <?php } ?>

      res = new LiveResults.AjaxViewer(<?= ($isLocal ? "true" : "false") ?>, <?= json_encode($compID, JSON_HEX_TAG) ?>, <?= json_encode($lang) ?>,
        "divClasses", "divLastPassings", "resultsHeader", "divResults", "txtResetSorting",
        Resources, <?= $isMultiDayEvent ?>, <?= (($isSingleClass || $isSingleClub) ? "true" : "false") ?>,
        "setAutomaticUpdateText", "setCompactViewText", runnerStatus, false, "",
        <?= ($isEmmaComp ? "true" : "false") ?>, <?= ($isTime4oComp ? "true" : "false") ?>);

      <?php if ($isTime4oComp && $LiveResID) { ?>
        res.LiveResID = <?= (int)$LiveResID ?>;
      <?php } ?>

      <?php if ($isSpeaker) { ?>
        res.speakerView = true;
        res.inactiveTimeout = 24 * 3600;
        var searchTimer = null;
        $('#searchBib').on('keyup', function() {
          clearTimeout(searchTimer);
          searchTimer = setTimeout(function() {
            res.searchRunner();
          }, 500);
        });
      <?php } ?>

      <?php if ($showEcardTimes) { ?>
        res.showEcardTimes = true;
      <?php } ?>

      <?php if ($showTimesInSprint) { ?>
        res.showTimesInSprint = true;
      <?php } ?>

      <?php if ($showCourseResults) { ?>
        res.showCourseResults = true;
      <?php } ?>

      // Set date and time zone
      res.compDate = "<?= $compDate ?>";
      res.eventTimeZoneDiff = <?= $eventTimeZoneDiff ?>;
      res.timeZone = <?= json_encode($timeZone, JSON_HEX_TAG) ?>;

      // Insert comp name
      var compName = "<?= addslashes($compName) ?>";
      compName = compName.substring(0, (res.browserType == 1 ? 40 : 60))
      $("#compname").html(compName);

      // Show tenth of seconds
      <?php if ($showTenths) { ?>
        res.setShowTenth(true);
      <?php } ?>

      // Modify high time
      <?php if ($highTime) { ?>
        res.highTime = <?= $highTime ?>
      <?php } ?>

      // Set ranked startlist
      <?php if (!$rankedStartlist) { ?>
        res.rankedStartlist = false;
      <?php } ?>

      // Qualification limits and classes (last limit is default)
      res.qualLimits = [<?= $qualLimits ?>];
      res.qualClasses = [<?= $qualClasses; ?>];

      // Initialize info text
      $("#divInfoText").html("<?= $infoText ?>");

      // Set Livelox ID
      res.LiveloxID = "<?= $liveloxid ?>";

      <?php if (!$isSingleClass && !$isSingleClub) { ?>
        $("#divClasses").html("<?= $_LOADINGCLASSES ?>...");
      <?php } ?>
      // The DOM is ready and configuration is complete; dependent Time4o reads await classes.
      res.updateClassList(true);
      <?php if ($isSingleClass) { ?>
        res.chooseClass(<?= json_encode($singleClass, JSON_HEX_TAG | JSON_INVALID_UTF8_SUBSTITUTE) ?>);
      <?php } else if ($isSingleClub) { ?>
        res.viewClubResults(<?= json_encode($singleClub, JSON_HEX_TAG | JSON_INVALID_UTF8_SUBSTITUTE) ?>);
      <?php } else { ?>
        res.onload();
      <?php } ?>
      <?php if ($isSpeaker) { ?>
        res.updateRunnerList();
      <?php } ?>
      <?php if ($showLastPassings) { ?>
        res.updateLastPassings();
      <?php } ?>

      var locked = undefined;
      if (typeof(Storage) !== "undefined")
        var locked = (localStorage.getItem("classLock") == "true");

      // If mobile: close top and use unpinned class column
      <?php if (!$isSingleClass && !$isSingleClub) { ?>
        if (res.browserType == 1) {
          closeTop();
          if (locked == undefined || !locked)
            togglelocked();
        } else {
          document.getElementById("switchTopClick").classList.toggle("change");
          $("#topBar").height('auto');
          topBar = true;
          if (locked != undefined && !locked)
            togglelocked();
        }
      <?php } ?>

      // If Time4o - close top (until delivery of last passings)
      <?php if ($isTime4oComp) { ?>
        closeTop();
      <?php } ?>

      loadFontSize();

      // Add no screen sleep
      document.addEventListener("click", enableNoSleep);

      // Set class column height
      setTimeout(function() {
        setClassColumnHeight();
      }, 500);

      // Set initial class list state
      <?php if (!$isSingleClass && !$isSingleClub) { ?>
        $('#classColumnContent').addClass('closed');
      <?php } ?>

      // Show/hide class column
      // Only use mouseover on desktop (browserType != 1)
      if (res.browserType != 1) {
        $('#dropbtnClass').on('mouseover', function() {
          showClassList();
        });

        $('#classSelector').on('mouseover', function() {
          showClassList();
        });

        $('#divClassColumn').on('mouseleave', function() {
          hideClassList();
        });
      }

      $(document).on('click', function(event) {
        if (!$(event.target).closest('#divClassColumn, #dropbtnClass, #classSelector').length)
          hideClassList();
      });
    });

    function showClassList() {
      if ($('#classColumnContent').length && $('#classColumnContent').hasClass('closed')) {
        $('#classColumnContent').removeClass('closed').addClass('open');
        setClassColumnHeight();
      }
    }

    function hideClassList() {
      if ($('#classColumnContent').length && $('#classColumnContent').hasClass('open'))
        $('#classColumnContent').removeClass('open').addClass('closed');
    }

    function toggleClassList(event) {
      if (event) {
        event.stopPropagation();
      }
      if ($('#classColumnContent').length) {
        if ($('#classColumnContent').hasClass('open')) {
          hideClassList();
        } else {
          showClassList();
        }
      }
    }

    let wakeLock = null;
    async function enableNoSleep() {
      if (wakeLock !== null && !wakeLock.released) {
        console.log("Wake lock is already active");
        return;
      }
      try {
        wakeLock = await navigator.wakeLock.request("screen");
        console.log("Wake lock is now active");
      } catch (err) {
        console.error("Failed to acquire wake lock:", err);
      }
    }

    function setClassColumnHeight() {
      if (!$('#classColumnContent').length) return;
      var windowHeight = $(window).height();
      var elementOffsetTop = $('#classColumnContent').offset().top;
      var newHeight = windowHeight - elementOffsetTop - 10;
      $('#classColumnContent').css('max-height', newHeight);
    }

    function toggleInfoModal(event) {
      if (event) event.stopPropagation();
      var modal = document.getElementById('infoModal');
      if (!modal) return;
      if (modal.style.display === 'none') {
        // Sync mirror spans into modal spans before showing
        syncInfoModal();
        modal.style.display = 'flex';
      } else {
        modal.style.display = 'none';
      }
    }

    function hideInfoModal(event) {
      var modal = document.getElementById('infoModal');
      if (modal) modal.style.display = 'none';
    }

    function syncInfoModal() {
      var map = {
        'infoRunners': 'numberOfRunners',
        'infoRunnersTotal': 'numberOfRunnersTotal',
        'infoRunnersStarted': 'numberOfRunnersStarted',
        'infoRunnersFinished': 'numberOfRunnersFinished'
      };
      for (var dest in map) {
        var src = document.getElementById(map[dest]);
        var dst = document.getElementById(dest);
        if (src && dst) dst.innerHTML = src.innerHTML;
      }
    }

    $(window).on('resize orientationchange', function() {
      setClassColumnHeight();
      if (res)
        res.updateScrollY();
    });

    function togglelocked() {
      var content = document.querySelector('.class-column');
      if (!content) return;
      if (content.classList.contains('unpinned')) {
        content.classList.remove('unpinned');
        $('#classColumnContent').removeClass('unpinned');
        $('#locksymbol').removeClass('fa-unlock').addClass('fa-lock').removeClass('lockunpinned');;
        if (typeof(Storage) !== "undefined")
          localStorage.setItem("classLock", true);
      } else {
        content.classList.add('unpinned');
        $('#classColumnContent').addClass('unpinned');
        $('#locksymbol').removeClass('fa-lock').addClass('fa-unlock');
        if (typeof(Storage) !== "undefined")
          localStorage.setItem("classLock", false);
        $('#locksymbol').removeClass('pinned').addClass('lockunpinned');
      }
      if ($.fn.dataTable.isDataTable('#divResults'))
        $('#divResults').DataTable().columns.adjust();
    }

    function loadFontSize() {
      if (typeof(Storage) !== "undefined") {
        var size = localStorage.getItem("fontSize");
        if (size > 0)
          $("table").css("font-size", size + "px");
      }
    }

    function changeFontSize(val) {
      var size = $("table").css("font-size");
      var newSize = parseInt(size.replace(/px/, "")) + val;
      $("table").css("font-size", newSize + "px");
      if (typeof(Storage) !== "undefined")
        localStorage.setItem("fontSize", newSize);
      if ($.fn.dataTable.isDataTable('#divResults'))
        $('#divResults').DataTable().columns.adjust();
    }

    function switchTop() {
      if (topBar)
        closeTop();
      else
        openTop();
    }

    function openTop() {
      $("#topBar").height('auto');
      var height = $("#topBar").height();
      $("#topBar").height(0);
      $("#topBar").animate({
        'height': height
      }, 300, function() {
        if (res)
          res.updateScrollY();
      });
      topBar = true;
      res.autoUpdateLastPassings = true;
      res.updateLastPassings();
    }

    function closeTop() {
      $("#topBar").animate({
        'height': '0px'
      }, 300, function() {
        if (res)
          res.updateScrollY();
      });
      topBar = false;
      res.autoUpdateLastPassings = false;
      res.stopStream("passings");
    }

    function openInNewTab(type) {
      if (!res) return;

      var value, paramName;

      if (res.curClassName) {
        value = res.curClassName;
        paramName = 'class';
      } else if (res.curClubName) {
        value = res.curClubName;
        paramName = 'club';
      } else {
        return;
      }

      <?php if ($LiveResID != "") { ?>
        var url = 'followfull.php?comp=<?= rawurlencode($LiveResID) ?>';
      <?php } else if ($isEmmaComp) { ?>
        var url = 'followfull.php?emma&comp=<?= rawurlencode($compID) ?>';
      <?php } else { ?>
        var url = 'followfull.php?time4o&comp=<?= rawurlencode($compID) ?>';
      <?php } ?>
      <?php if ($lang != 'no') { ?>
        url += '&lang=<?= $lang ?>';
      <?php } ?>
      url += '&' + paramName + '=' + encodeURIComponent(value);
      window.open(url, '_blank');
    }
  </script>
</head>

<body>
  <!-- MAIN DIV -->
  <div id="main">
    <?php if (!$isSingleClass && !$isSingleClub) { ?>
      <table style="width:100%; table-layout:fixed;" cellpadding="0" cellspacing="3" border="0">
        <tr valign="top">
          <td align="center">
            <div id="topBar" style="overflow: hidden">
              <?php if ($organizer == "Freidig/Wing/Malvik") { ?> <img src="images/NMSponsWeb.jpg" height="50"><br> <?php } ?>
              <?php if (in_array($LiveResID, array("10118", "10119", "10120", "10121"))) { ?> <img src="images/NM2021top.jpg" height="50"><br> <?php } ?>
              <?php if (in_array($LiveResID, array("10110", "10111", "10112"))) { ?> <img src="images/NMNC2021top.jpg" height="50"><br> <?php } ?>
              <table border="0" cellpadding="3px" cellspacing="0" width="100%" style="background-color:var(--bkdark); padding: 5px">
                <tr>
                  <?php if (!$isTime4oComp && $image != "") { ?> <td width="60" class="topbar-image"><img src="<?php echo ($image) ?>" height="60"></td> <?php } ?>
                  <td valign="top" class="lastpassings-cell"><span style="color:#FFF; text-decoration: none; font-size: 1em;"><b><?= $_LASTPASSINGS ?></b><br>
                      <div id="divLastPassings" class="passings-container"></div>
                    </span></td>
                </tr>
              </table>
            </div>
          </td>
        </tr>

        <?php if ($showInfo) { ?>
          <tr valign="top">
            <td align="center">
              <div id="scrollBar" style="overflow: hidden">
                <table border="0" cellpadding="3px" cellspacing="0" width="100%" style="background-color:var(--bkdark); padding: 0px">
                  <tr>
                    <td valign="top"><span style="color:#FFF; text-decoration: none; font-size: 1em;">
                        <div id="divInfoText"></div>
                      </span></td>
                  </tr>
                </table>
              </div>
            </td>
          </tr>
        <?php } ?>

        <tr valign="top" style="background-color:var(--bkdark); color:#FFF">
          <td width="100%">
            <table border="0" cellpadding="3 px" cellspacing="0" width="100%" style="table-layout:fixed;">
              <tr>
                <td align="left">
                  <button class="navbtn" onclick="location.href='<?= $indexRef ?>'" title="<?= $_CHOOSECMP ?>"><span class="fa-solid fa-bars"></span></button>
                  <button class="navbtn" id="switchTopClick" onclick="switchTop()" title="<?= $_LASTPASSINGS ?>"><span class="fa-solid fa-arrows-up-down"></span></button>
                  <button class="navbtn" onclick="changeFontSize(2)" title="<?= $_LARGER ?>"><span class="fa-solid fa-plus"></span></button>
                  <button class="navbtn" onclick="changeFontSize(-2)" title="<?= $_SMALLER ?>"><span class="fa-solid fa-minus"></span></button>
                  <span id="colSelector" style="display: inline-block;"></span>
                  <button class="navbtn" id="openInNewWindowBtn" onclick="openInNewTab()" title="<?= $_OPENINNEWWINDOW ?>" style="display:none;"><span class="fa-solid fa-arrow-up-right-from-square"></span></button>
                  <button class="navbtn" id="infoBtnTop" onclick="toggleInfoModal(event)" title="Info"><span class="fa-solid fa-circle-info"></span></button>
                  &nbsp;
                  <span id="compname" class="text-truncate" style="font-weight: bold;">loading comp name...</span>
                </td>
              </tr>
              <?php if ($isSpeaker) { ?>
                <tr>
                  <td align="left">
                    <input type="text" id="searchBib" placeholder="Startno..." size="3em"> <span id="searchRunner">Ukjent startnummer</span>
                  </td>
                  <td align="right">
                    <a href="radio.php?code=0&amp;posttime=999&amp;pretime=999&amp;comp=<?= rawurlencode($LiveResID) ?>"><?= $_START ?></a> |
                    <a href="radio.php?code=-1&amp;comp=<?= rawurlencode($LiveResID) ?>">Melde</a> |
                    <a href="radio.php?code=1000&amp;comp=<?= rawurlencode($LiveResID) ?>"><?= $_CONTROLFINISH ?></a> |
                    <a href="https://time.is/Oslo" id="time_is_link" rel="nofollow" style="text-decoration: none; color: #FFF"></a><span id="Oslo_z71e"></span>
                  </td>
                </tr>
              <?php } ?>
            </table>
          </td>
        </tr>

        <tr>
          <td valign="top" width="100%">
          <?php } ?>
          <table width="100%" cellpadding="3px" cellspacing="0px" border="0" style="background-color:var(--bkdark); color:#FFF">
            <tr>
              <td align="left">
                <div class="dropdownClass">
                  <?php if (!$isSingleClass && !$isSingleClub) { ?>
                    <button id="classSelector" class="navbtn" onclick="toggleClassList(event)"><span class="fa-solid fa-bars"></span></button>
                  <?php } ?>
                  &nbsp;
                  <?php if ($isLiveResComp) { ?>
                    <span id="liveIndicator"></span>
                  <?php } ?>
                  <button id="dropbtnClass" class="dropbtnClass" onclick="toggleClassList(event)">
                    <span id="resultsHeader"><b><?= $_NOCLASSCHOSEN ?></b></span>
                  </button>
                  <span id="classRunnerCount"></span>
                </div>
              </td>
              <td align="right"><span id="divLivelox" class="splitChooser"></span> &nbsp;<span id="txtResetSorting" class="splitChooser"></span></td>
            </tr>
          </table>
          <div class="container">
            <?php if (!$isSingleClass && !$isSingleClub) { ?>
              <div class="class-column" id="divClassColumn">
                <div id="classColumnContent" class="class-column-content">
                  <div class="lock" onclick="togglelocked()">
                    <span id="locksymbol" class="fa-solid fa-lock"></span>
                  </div>
                  <?php if ($isTime4oComp && $image != "") { ?>
                    <div class="class-column-header-image"><img src="<?= $image ?>" style="max-width:100%; max-height:60px; display:block; margin: 5px auto;"></div>
                    <hr>
                  <?php } ?>
                  <div id="divClasses"></div>
                </div>
              </div>
            <?php } ?>
            <div class="result-column">
              <table id="divResults" width="100%"></table>
            </div>
          </div>
          </td>
        </tr>
      </table>
  </div>

  <!-- Info modal -->

  <!-- Hidden spans kept for JS updates; displayed in info modal -->
  <span id="numberOfRunners" style="display:none"></span>
  <?php if ($isLiveResComp) { ?>
    <span id="numberOfRunnersTotal" style="display:none"></span>
    <span id="numberOfRunnersStarted" style="display:none"></span>
    <span id="numberOfRunnersFinished" style="display:none"></span>
  <?php } ?>

  <div id="infoModal" class="info-modal" style="display:none;" onclick="hideInfoModal(event)">
    <div class="info-modal-content" onclick="event.stopPropagation()">
      <button class="info-modal-close navbtn" onclick="toggleInfoModal()"><span class="fa-solid fa-xmark"></span></button>
      <div style="font-size:0.85em; line-height:1.8em; padding-right:30px;">
        <?php if ($isLiveResComp) { ?>
          <b>Antall:</b> <span id="infoRunners"></span> &nbsp;|
          <b>Totalt:</b> <span id="infoRunnersTotal"></span> &nbsp;|
          <b><?= $_START ?>:</b> <span id="infoRunnersStarted"></span> &nbsp;|
          <b><?= $_CONTROLFINISH ?>:</b> <span id="infoRunnersFinished"></span><br>
        <?php } ?>
        Last update: <span id="lastupdate"></span><br>
        Update interval: <span id="updateinterval"></span>s<br>
        <?php if ($isTime4oComp) { ?>
          Timing data from Time4o:
          <a href="https://time4o.com/" target="_blank"><img src="images/time4o_small.svg" height="10px"> time4o.com</a><br>
        <?php } ?>
        Organizer guide: <a href="https://palkitt.github.io/liveresults/guide_no" target="_blank">Guide</a><br>
        &copy; Liveresults: <a href="https://github.com/palkitt/liveresults" target="_blank">Source code</a>
      </div>
    </div>
  </div>
</body>

</html>
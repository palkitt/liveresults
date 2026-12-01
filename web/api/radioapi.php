<?php
require_once __DIR__ . '/jsonresponse.php';
function validPassingCursor()
{
	$since = $_GET['since'] ?? '';
	if (!is_string($since))
		return false;
	foreach (array('since_dbid', 'since_control') as $key) {
		if (!isset($_GET[$key])) {
			if ($since !== '')
				return false;
			continue;
		}
		if (!is_string($_GET[$key]) || !preg_match('/\A-?(?:0|[1-9][0-9]*)\z/', $_GET[$key]) ||
			filter_var($_GET[$key], FILTER_VALIDATE_INT) === false || ($since === '' && (int)$_GET[$key] !== 0))
			return false;
	}
	if ($since === '')
		return true;
	$date = DateTime::createFromFormat('!Y-m-d H:i:s', $since);
	return $date !== false && $date->format('Y-m-d H:i:s') === $since;
}
if (liveResultsPreflight(array('getradiopassings')))
	return;

date_default_timezone_set("Europe/Oslo");
if (isset($_GET['comp']) && !is_numeric($_GET['comp'])) {
	liveResultsJsonError('Wrong comp id');
	return;
} else if (isset($_GET['comp']))
	$compid = $_GET['comp'];

$hightime = 60;
if ($_SERVER['HTTP_HOST'] == 'localhost' || $_SERVER['SERVER_NAME'] == 'localhost')
	$refreshTime = 2;
else
	$refreshTime = 5;
$lang = "no";
if (isset($_GET['lang']))
	$lang = $_GET['lang'];

include_once("../templates/emmalang_en.php");
include_once("../templates/emmalang_$lang.php");
include_once("../templates/classEmma.class.php");

$RunnerStatus = array("1" =>  $_STATUSDNS, "2" => $_STATUSDNF, "11" =>  $_STATUSWO, "12" => $_STATUSMOVEDUP, "9" => $_STATUSNOTSTARTED, "0" => $_STATUSOK, "3" => $_STATUSMP, "4" => $_STATUSDSQ, "5" => $_STATUSOT, "9" => "", "10" => "", "13" => $_STATUSFINISHED);

if (!isset($_GET['method']))
	$_GET['method'] = null;

$pretty = isset($_GET['pretty']);
$br = $pretty ? "\n" : "";

if ($_GET['method'] == 'getradiopassings') {
	$currentComp = new Emma($_GET['comp']);
	$RT = insertHeader($refreshTime);
	$isActive = $currentComp->IsCompActive();
	$code = $_GET['code'] ?? null;
	$normalizedCode = is_string($code) && preg_match('/\A-?[0-9]+\z/', $code)
		? (($code[0] === '-' ? '-' : '') . (ltrim(ltrim($code, '-'), '0') ?: '0')) : null;
	if ($normalizedCode === null || filter_var($normalizedCode, FILTER_VALIDATE_INT) === false) {
		liveResultsJsonError('Invalid control code');
		return;
	}
	$cursorV2 = isset($_GET['cursor_v2']) && $_GET['cursor_v2'] === '1' && (int)$code !== -2;
	if ($cursorV2 && !validPassingCursor()) {
		liveResultsJsonError('Invalid passing cursor');
		return;
	}
	$maxNum = 100;

	if (isset($_GET['last_hash']))
		$lastUpdate = $_GET['last_hash']; // Use last hash to contain last update time
	else
		$lastUpdate = "";
	if ($cursorV2)
		$lastUpdate = $_GET['since'] ?? '';

	$minBib = null;
	$maxBib = null;
	if ($cursorV2 || (int)$code === -2) {
		foreach (array('minbib', 'maxbib') as $key) {
			if (array_key_exists($key, $_GET) &&
				(!is_string($_GET[$key]) || !preg_match('/\A-?(?:0|[1-9][0-9]*)\z/', $_GET[$key]) ||
					filter_var($_GET[$key], FILTER_VALIDATE_INT) === false)) {
				liveResultsJsonError('Invalid bib range');
				return;
			}
		}
		$minBib = isset($_GET['minbib']) ? (int)$_GET['minbib'] : null;
		$maxBib = isset($_GET['maxbib']) ? (int)$_GET['maxbib'] : null;
		if ($minBib !== null && $maxBib !== null && $minBib > $maxBib) {
			liveResultsJsonError('Invalid bib range');
			return;
		}
	}

	$sinceDbid = $cursorV2 ? (int)($_GET['since_dbid'] ?? 0) : 0;
	$sinceControl = $cursorV2 ? (int)($_GET['since_control'] ?? 0) : 0;
	$lastPassings = $minBib !== null || $maxBib !== null
		? $currentComp->getRadioPassings($code, $lastUpdate, $maxNum, $sinceDbid, $sinceControl, $cursorV2, $minBib, $maxBib)
		: ($cursorV2
		? $currentComp->getRadioPassings($code, $lastUpdate, $maxNum, $sinceDbid, $sinceControl, true)
		: $currentComp->getRadioPassings($code, $lastUpdate, $maxNum));

	$first = true;
	$num = 0;
	$ret = "";
	$firstStarted = false;
	$lasttime = 0;
	$changedTime = "";
	$newSince = $lastUpdate;
	$newSinceDbid = $sinceDbid;
	$newSinceControl = $sinceControl;
	foreach ((array)$lastPassings as $pass) {
		$num += 1;
		$age = time() - strtotime($pass['Changed']);
		$modified = $age < $hightime ? 1 : 0;

		$status = $pass['Status'];
		$time   = $pass['Time'];
		$control = $pass['Control'];

		if ($first)
			$changedTime = $pass['changedRaw'];
		else
			$ret .= ",$br";

		if ($status == 1 && $control = 100) {
			$pre = "<del>";
			$post = "</del>";
		} else {
			$pre = "";
			$post = "";
		}

		$ret .= "{\"passtime\": \"" . date("H:i:s", strtotime($pass['Changed'])) . "\",
				\"name\": \"" . $pre . $pass['Name'] . $post . "\",
				\"dbid\": \"" . $pre . $pass['dbid'] . $post . "\",
				\"bib\": \"" . $pre . $pass['bib'] . $post . "\",
				\"club\": \"" . $pre . $pass['Club'] . $post . "\",
				\"class\": \"" . $pre . $pass['class'] . $post . "\",
				\"control\": " . $pass['Control'] . ",
				\"controlName\" : \"" . $pass['pname'] . "\",
				\"time\": \"" . $pre . formatTime($time, $status, $code, $RunnerStatus) . $post . "\",
				\"status\" : \"" . $pass['Status'] . "\",
				\"compName\": \"" . $pass['compName'] . "\"";
		if ($cursorV2) {
			$ret .= ", \"cursor_time\": " . json_encode($pass['changedRaw']) . ", \"cursor_dbid\": " . intval($pass['dbid']) . ", \"cursor_control\": " . intval($pass['Control']);
			$tuple = array($pass['changedRaw'], intval($pass['dbid']), intval($pass['Control']));
			if ($newSince === '' || $tuple > array($newSince, $newSinceDbid, $newSinceControl)) {
				$newSince = $tuple[0];
				$newSinceDbid = $tuple[1];
				$newSinceControl = $tuple[2];
			}
		}

		// Left in forest
		if ($code == -2) {
			$timeDiff = -2;
			$rank = -1;
			$ret .= ",\"rank\": " . $rank . ",\"timeDiff\": " . $timeDiff;
			$ret .= ",\"ecard1\": " . (isset($pass["ecard1"]) ? $pass["ecard1"] : 0);
			$ret .= ",\"ecard2\": " . (isset($pass["ecard2"]) ? $pass["ecard2"] : 0);
			$ret .= ",\"checked\": " . ($pass["ecardchecked"] == 1 ? 1 : 0);
		}

		// All cases exept from left in forest. Use hash as last updated time
		else {
			if (($status == 0) || ($status == 9) || ($status == 10)) {
				$rankTime = $currentComp->getRankForSplitInClass($pass['class'], $pass['Control'], $time);
				$rank = $rankTime['rank'] + 1;
				if ($rank > 1)
					$timeDiff = $time - $rankTime['bestTime'];
				else if ($rank == 1) {
					// Query for second best time
					$secondBest = $currentComp->getSecondBestSplitInClass($pass['class'], $pass['Control']);
					if (count($secondBest) < 2)
						$timeDiff = -1;
					else
						$timeDiff = $time - $secondBest[1]['Time'];
				}
			} else {
				$rank = -1;
				$timeDiff = -1;
			}
			$ret .= ",\"rank\": " . $rank . ",\"timeDiff\": " . $timeDiff;
		}
		$ret .= "$br}";
		$first = false;
	}

	if ($code == -2) {
		$hash = MD5($ret);
		if (liveResultsLegacyHashMatches($hash))
			liveResultsSendJson("{ \"status\": \"NOT MODIFIED\", \"rt\": $RT, \"active\": $isActive}", false);
		else
			liveResultsSendJson("{ \"status\": \"OK\", $br\"passings\" : [$br$ret$br],$br \"hash\": \"$hash\", \"rt\": $RT, \"active\": $isActive}");
	} else {
		if (!$cursorV2 && $num == 0 && !liveResultsConditionalRequest())
			liveResultsSendJson("{ \"status\": \"NOT MODIFIED\", \"rt\": $RT, \"active\": $isActive}", false);
		else {
			$cursor = $cursorV2 ? $newSince : ($num == 0 ? $lastUpdate : $changedTime);
			$cursorFields = $cursorV2 ? ", \"since\": " . json_encode($newSince) . ", \"since_dbid\": $newSinceDbid, \"since_control\": $newSinceControl" : "";
			liveResultsSendJson("{ \"status\": \"OK\", $br\"passings\" : [$br$ret$br],$br \"hash\": \"$cursor\"$cursorFields, \"rt\": $RT, \"active\": $isActive}");
		}
	}
} else {
	liveResultsJsonError('No method given');
}

function formatTime($time, $status, $code, &$RunnerStatus)
{
	global $lang;
	global $_FREESTART;

	if (($status != "0") && ($status != "9") && ($status != "10"))
		return $RunnerStatus[$status]; //$status;

	if ($time == -999)
		return $_FREESTART;

	if ($time == -1)
		return "";

	if ($time < 0)
		return "*";

	else {
		if ($lang == "no" or $lang == "fi") {
			$hours = floor($time / 360000);
			$minutes = floor(($time - $hours * 360000) / 6000);
			$seconds = floor(($time - $hours * 360000 - $minutes * 6000) / 100);

			if ($hours > 0)
				return $hours . ":" . str_pad("" . $minutes, 2, "0", STR_PAD_LEFT) . ":" . str_pad("" . $seconds, 2, "0", STR_PAD_LEFT);
			else
				return $minutes . ":" . str_pad("" . $seconds, 2, "0", STR_PAD_LEFT);
		} else {
			$minutes = floor($time / 6000);
			$seconds = floor(($time - $minutes * 6000) / 100);
			return str_pad("" . $minutes, 2, "0", STR_PAD_LEFT) . ":" . str_pad("" . $seconds, 2, "0", STR_PAD_LEFT);
		}
	}
}

function insertHeader($refreshTime, $update = true)
{
	global $CHARSET;
	if ($update) {
		global $currentComp;
		$UF = $currentComp->GetUpdateFactor();
		$RT = round($refreshTime / $UF + 0.4); // Updated refresh time
	} else
		$RT = $refreshTime;

	liveResultsJsonHeaders($RT, $CHARSET);

	return $RT;
}

function urlRawDecode($raw_url_encoded)
{
	# Hex conversion table
	$hex_table = array(
		0 => 0x00,
		1 => 0x01,
		2 => 0x02,
		3 => 0x03,
		4 => 0x04,
		5 => 0x05,
		6 => 0x06,
		7 => 0x07,
		8 => 0x08,
		9 => 0x09,
		"A" => 0x0a,
		"B" => 0x0b,
		"C" => 0x0c,
		"D" => 0x0d,
		"E" => 0x0e,
		"F" => 0x0f
	);

	# Fixin' latin character problem
	if (preg_match_all("/\%C3\%([A-Z0-9]{2})/i", $raw_url_encoded, $res)) {
		$res = array_unique($res = $res[1]);
		$arr_unicoded = array();
		foreach ((array)$res as $key => $value) {
			$arr_unicoded[] = chr(
				(0xc0 | ($hex_table[substr($value, 0, 1)] << 4))
					| (0x03 & $hex_table[substr($value, 1, 1)])
			);
			$res[$key] = "%C3%" . $value;
		}

		$raw_url_encoded = str_replace(
			$res,
			$arr_unicoded,
			$raw_url_encoded
		);
	}

	# Return decoded  raw url encoded data
	return rawurldecode($raw_url_encoded);
}

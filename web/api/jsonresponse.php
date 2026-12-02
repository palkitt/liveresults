<?php

function liveResultsJsonHeaders($refreshTime, $charset = 'utf-8')
{
	header('Content-Type: application/json; charset=' . $charset);
	header('Access-Control-Allow-Origin: *');
	header('Access-Control-Expose-Headers: ETag, Date, Expires, Cache-Control, X-LiveResults-Poll-After');
	header('X-LiveResults-Poll-After: ' . $refreshTime);
	$maxAge = max(0, $refreshTime - 1);
	header('Cache-Control: max-age=' . $maxAge);
	header('Expires: ' . gmdate('D, d M Y H:i:s \G\M\T', time() + $maxAge));
}

function liveResultsPreflight($readMethods)
{
	if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'OPTIONS' ||
		!in_array($_GET['method'] ?? null, $readMethods, true))
		return false;

	header('Access-Control-Allow-Origin: *');
	header('Access-Control-Allow-Methods: GET, OPTIONS');
	header('Access-Control-Allow-Headers: If-None-Match');
	header('Access-Control-Max-Age: 600');
	http_response_code(204);
	return true;
}

function liveResultsConditionalRequest()
{
	return ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET' &&
		array_key_exists('HTTP_IF_NONE_MATCH', $_SERVER);
}

function liveResultsLegacyHashMatches($hash)
{
	return !liveResultsConditionalRequest() &&
		isset($_GET['last_hash']) && $_GET['last_hash'] == $hash;
}

function liveResultsEtagMatches($header, $etag)
{
	$header = trim($header, " \t");
	if ($header === '*')
		return true;

	// Commas are allowed inside opaque tags, so splitting the header is unsafe.
	$tag = '(?:W/)?"[\x21\x23-\x7E\x80-\xFF]*"';
	if (!preg_match('~\A' . $tag . '(?:[ \t]*,[ \t]*' . $tag . ')*\z~', $header))
		return false;

	preg_match_all('~' . $tag . '~', $header, $matches);
	$opaque = preg_replace('~^W/~', '', $etag);
	foreach ($matches[0] as $candidate) {
		if (preg_replace('~^W/~', '', $candidate) === $opaque)
			return true;
	}
	return false;
}

function liveResultsJsonError($message, $httpStatus = 400, $status = 'ERR')
{
	liveResultsJsonHeaders(0);
	header_remove('ETag');
	header('Cache-Control: no-store');
	http_response_code($httpStatus);
	echo json_encode(array('status' => $status, 'message' => $message));
}

function liveResultsSendJson($body, $withEtag = true)
{
	$payload = json_decode($body);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) {
		$reason = json_last_error() === JSON_ERROR_NONE ? 'Expected a JSON object' : json_last_error_msg();
		error_log('LiveResults JSON encoding failure for ' . ($_GET['method'] ?? '') . ': ' . $reason);
		liveResultsJsonError('Unable to encode results', 500);
		return;
	}

	if (http_response_code() >= 400 || in_array($payload->status ?? null, array('ERR', 'Error', 'ERROR'), true)) {
		header_remove('ETag');
		header('Cache-Control: no-store');
		echo $body;
		return;
	}

	if ($withEtag && ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET') {
		$etag = 'W/"' . hash('sha256', $body) . '"';
		header('ETag: ' . $etag);
		if (liveResultsConditionalRequest() && liveResultsEtagMatches($_SERVER['HTTP_IF_NONE_MATCH'], $etag)) {
			http_response_code(304);
			return;
		}
	}
	echo $body;
}

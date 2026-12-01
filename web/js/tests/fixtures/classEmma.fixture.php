<?php
$CHARSET = 'utf-8';

function mysqli_real_escape_string($connection, $value)
{
	return addslashes($value);
}

class Emma
{
	public $m_Conn = null;
	private $data;

	function __construct($competition)
	{
		$this->data = json_decode(file_get_contents(dirname(__DIR__) . '/fixture.json'), true, 512, JSON_THROW_ON_ERROR);
		$this->read('construct', $competition);
	}

	private function read($method, $value)
	{
		file_put_contents(dirname(__DIR__) . '/reads.jsonl', json_encode(array($method, $value)) . "\n", FILE_APPEND);
		return $value;
	}

	private function row()
	{
		return array(
			'DbId' => 1, 'Bib' => 1, 'Name' => $this->data['runnerName'],
			'Club' => 'Fixture Club', 'Class' => 'Fixture Open', 'Length' => 3000,
			'Time' => $this->data['result'], 'Status' => 0, 'Place' => 1, 'TimePlus' => 0,
			'Changed' => $this->data['timestamp'], 'start' => 3600000
		);
	}

	private function rows()
	{
		return $this->data['deleted'] ? array() : array($this->row());
	}

	function GetUpdateFactor() { return $this->read(__FUNCTION__, $this->data['updateFactor']); }
	function IsCompActive() { return $this->read(__FUNCTION__, $this->data['active']); }
	function InfoText() { return $this->read(__FUNCTION__, $this->data['infoText']); }
	function Classes($mask = null) { return $this->read(__FUNCTION__, array(array('Class' => 'Fixture Open'))); }
	function Courses($class) { return $this->read(__FUNCTION__, array(1)); }
	function CourseNames($course = null) { return $this->read(__FUNCTION__, array(array('courseno' => 1, 'coursename' => $this->data['courseName']))); }
	function numberOfRunners() { return $this->read(__FUNCTION__, array(array('num' => $this->data['count']))); }
	function numberOfStartedRunners() { return $this->read(__FUNCTION__, array(array('num' => 1))); }
	function numberOfFinishedRunners() { return $this->read(__FUNCTION__, array(array('num' => 1))); }
	function getClassLastChanged($class) { return $this->read(__FUNCTION__, $this->data['timestamp']); }
	function getClassesLastChanged() { return $this->read(__FUNCTION__, array(array('class' => 'Fixture Open', 'lastchanged' => $this->data['timestamp']))); }
	function getAllSplitsForClass($class) { return $this->read(__FUNCTION__, in_array($class, array('Fixture Open', 'Fixture Relay-1')) ? $this->rows() : array()); }
	function getAllSplitsForCourse($course) { return $this->read(__FUNCTION__, $this->rows()); }
	function getClubResults($club) { return $this->read(__FUNCTION__, $this->rows()); }
	function getSplitControlsForClub($club) { return $this->read(__FUNCTION__, array()); }
	function getSplitControlsForClass($class) { return $this->read(__FUNCTION__, array(array('code' => 31, 'name' => $this->data['splitName']))); }
	function getAllSplitControls() { return $this->read(__FUNCTION__, array(array('classname' => 'Fixture Open', 'code' => 31, 'name' => $this->data['splitName'], 'corder' => 1))); }
	function getEcardTimesForClassCourse($class, $course) { return $this->read(__FUNCTION__, $this->data['ecardError'] ? null : array($this->rows(), array())); }

	function getRunners()
	{
		return $this->read(__FUNCTION__, array(array(
			'dbid' => 1, 'bib' => 1, 'name' => $this->data['runnerName'], 'club' => 'Fixture Club',
			'class' => 'Fixture Open', 'status' => 0, 'start' => 3600000,
			'ecard1' => 0, 'ecard2' => 0, 'ecardchecked' => 0
		)));
	}

	function getStartlist($class)
	{
		$rows = $this->getRunners();
		$rows[0]['length'] = 3000;
		return $this->read(__FUNCTION__, $rows);
	}

	function getLastPassings($limit, $since, $dbid)
	{
		$this->read(__FUNCTION__, array($limit, $since, $dbid));
		return $since === null && !$this->data['deleted'] ? array($this->passing()) : array();
	}

	private function passing()
	{
		return array(
			'Name' => $this->data['runnerName'], 'dbid' => 1, 'bib' => 1,
			'class' => 'Fixture Open', 'Club' => 'Fixture Club',
			'Changed' => $this->data['timestamp'], 'changedRaw' => $this->data['timestamp'],
			'Time' => $this->data['result'], 'Status' => 0, 'Control' => 1000,
			'pname' => 'Finish', 'place' => 1, 'compName' => 'Fixture Competition',
			'ecard1' => 0, 'ecard2' => 0, 'ecardchecked' => 0
		);
	}

	function getRadioPassings($code, $cursor, $limit)
	{
		$this->read(__FUNCTION__, array($code, $cursor, $limit));
		return $this->data['deleted'] || ($code != -2 && $cursor === $this->data['timestamp']) ? array() : array($this->passing());
	}

	function getRankForSplitInClass($class, $control, $time) { return array('rank' => 0, 'bestTime' => $time); }
	function getSecondBestSplitInClass($class, $control) { return array(); }
	static function SetLastActive($competition) { file_put_contents(dirname(__DIR__) . '/writes.log', (string)$competition); }
}

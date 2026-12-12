<?php
$root = getenv( 'WIKI_MEDIAWIKI_DIR' );
$path = rawurldecode( parse_url( $_SERVER['REQUEST_URI'], PHP_URL_PATH ) );
$_SERVER['HTTPS'] = 'on';
$_SERVER['SERVER_PORT'] = '443';

$serve = static function ( $script ) use ( $root ) {
	$_SERVER['SCRIPT_NAME'] = "/$script";
	$_SERVER['PHP_SELF'] = "/$script";
	$_SERVER['SCRIPT_FILENAME'] = "$root/$script";
	chdir( $root );
	return "$root/$script";
};

if ( preg_match( '#^/(load|api|rest|index)\.php(/|$)#', $path, $match ) ) {
	require $serve( $match[1] . '.php' );
	return;
}
if ( str_starts_with( $path, '/wiki/' ) ) {
	$_GET['title'] = substr( $path, 6 );
	$_REQUEST['title'] = $_GET['title'];
	require $serve( 'index.php' );
	return;
}
http_response_code( 404 );

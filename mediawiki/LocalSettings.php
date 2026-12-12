<?php
if ( !defined( 'MEDIAWIKI' ) ) {
	exit;
}

$wgSitename = 'Yannosay Wiki';
$wgMetaNamespace = 'Yannosay_Wiki';
$wgServer = 'https://wiki.yannosay.com';
$wgCanonicalServer = 'https://wiki.yannosay.com';
$wgScriptPath = '';
$wgArticlePath = '/wiki/$1';
$wgResourceBasePath = '';
$wgUsePathInfo = true;
$wgLanguageCode = 'en';
$wgLocaltimezone = 'UTC';
$wgCapitalLinks = true;

$wgDBtype = 'sqlite';
$wgDBname = 'yannosaywiki';
$wgSQLiteDataDir = getenv( 'WIKI_DATA_DIR' );
$wgCookiePrefix = 'yannosaywiki';
$wgSecretKey = getenv( 'WIKI_SECRET_KEY' );
$wgUpgradeKey = false;
$wgAuthenticationTokenVersion = '1';

$wgMainCacheType = CACHE_NONE;
$wgMessageCacheType = CACHE_NONE;
$wgParserCacheType = CACHE_NONE;
$wgSessionCacheType = CACHE_DB;
$wgCacheDirectory = getenv( 'WIKI_DATA_DIR' ) . '/cache';
$wgLocalisationCacheConf['store'] = 'files';
$wgLocalisationCacheConf['manualRecache'] = true;
$wgUseLocalMessageCache = true;
$wgJobRunRate = 0;
$wgEnableEmail = false;
$wgPingback = false;
$wgShowExceptionDetails = true;

$wgLogos = [
	'svg' => '/static/wiki-icon.svg',
	'icon' => '/static/wiki-icon.svg',
];
$wgFavicon = '/favicon.ico';
$wgAppleTouchIcon = '/apple-touch-icon.png';

$wgEnableUploads = true;
$wgFileExtensions = [ 'png', 'jpg', 'jpeg', 'webp', 'svg', 'gif' ];
$wgUploadPath = '/images';
$wgUploadDirectory = getenv( 'WIKI_IMAGES_DIR' );
$wgSVGNativeRendering = true;
$wgUseImageMagick = false;
$wgMaxImageArea = 100000000;
$wgThumbLimits = [ 120, 150, 180, 200, 250, 300, 400 ];
$wgDefaultUserOptions['thumbsize'] = 4;
$wgGalleryOptions = [ 'mode' => 'packed' ];
$wgAllowExternalImages = false;
$wgExternalLinkTarget = false;
$wgNoFollowLinks = false;

$wgGroupPermissions['*']['edit'] = false;
$wgGroupPermissions['*']['createaccount'] = false;

$wgRightsUrl = '';
$wgRightsText = '';

wfLoadSkin( 'Vector' );
$wgDefaultSkin = 'vector-2022';
$wgVectorNightMode = [ 'logged_out' => true, 'logged_in' => true, 'beta' => true ];
$wgVectorNightModeOptions = [ 'exclude' => [ 'mainpage' => false, 'pagetitles' => [], 'namespaces' => [], 'querystring' => [] ], 'include' => [] ];
$wgDefaultUserOptions['vector-theme'] = 'night';
$wgVectorResponsive = true;
$wgVectorLanguageInHeader = [ 'logged_in' => false, 'logged_out' => false ];

wfLoadExtension( 'ParserFunctions' );
$wgPFEnableStringFunctions = true;
wfLoadExtension( 'Cite' );
wfLoadExtension( 'ImageMap' );
wfLoadExtension( 'InputBox' );
wfLoadExtension( 'TemplateData' );
wfLoadExtension( 'SyntaxHighlight_GeSHi' );
if ( getenv( 'WIKI_PYGMENTIZE' ) ) {
	$wgPygmentizePath = getenv( 'WIKI_PYGMENTIZE' );
}

$wgHooks['SkinTemplateNavigation::Universal'][] = static function ( $skin, &$links ) {
	$repository = 'https://github.com/Yannosay/wiki';
	$title = $skin->getTitle();
	$links['user-menu'] = [];
	$links['user-page'] = [];
	$links['user-interface-preferences'] = [];
	$links['notifications'] = [];
	$links['actions'] = [];
	foreach ( [ 'namespaces', 'associated-pages' ] as $group ) {
		foreach ( array_keys( $links[$group] ?? [] ) as $key ) {
			if ( $key === 'talk' || str_ends_with( $key, '_talk' ) ) {
				unset( $links[$group][$key] );
			}
		}
	}
	$view = $links['views']['view'] ?? null;
	$links['views'] = $view ? [ 'view' => $view ] : [];
	$folders = [ NS_MAIN => 'Main', NS_PROJECT => 'Project', NS_HELP => 'Help', NS_TEMPLATE => 'Template', NS_CATEGORY => 'Category' ];
	if ( $title->exists() && isset( $folders[$title->getNamespace()] ) ) {
		$path = 'content/' . $folders[$title->getNamespace()] . '/' . rawurlencode( $title->getDBkey() ) . '.wiki';
		$links['views']['edit'] = [ 'class' => '', 'text' => 'Edit source', 'href' => "$repository/edit/main/$path" ];
		$links['views']['history'] = [ 'class' => '', 'text' => 'View history', 'href' => "$repository/commits/main/$path" ];
	}
};

$wgHooks['SidebarBeforeOutput'][] = static function ( $skin, &$sidebar ) {
	$keep = [ 'whatlinkshere', 'print' ];
	foreach ( array_keys( $sidebar['TOOLBOX'] ?? [] ) as $key ) {
		if ( !in_array( $key, $keep, true ) ) {
			unset( $sidebar['TOOLBOX'][$key] );
		}
	}
};

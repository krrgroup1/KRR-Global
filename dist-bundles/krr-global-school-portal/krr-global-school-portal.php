<?php
/**
 * Plugin Name: KRR Global School Portal & Virtual Classroom
 * Plugin URI:  https://krrglobal.online
 * Description: Securely embed the KRR Global School Management Portal, Virtual Classroom (with camera/mic/screen-share & local recording), and QR Report Card Verifier into any WordPress page using shortcodes.
 * Version:     1.0.0
 * Author:      KRR Global
 * License:     GPL-2.0-or-later
 * Text Domain: krr-global-portal
 */

if (!defined('ABSPATH')) {
    exit;
}

define('KRR_PORTAL_OPTION', 'krr_global_portal_settings');

function krr_portal_default_settings() {
    return array(
        'portal_url'     => 'https://krrglobal.online',
        'default_height' => '780px',
        'default_lang'   => 'en',
        'sandbox_mode'   => '0',
    );
}

function krr_portal_get_settings() {
    $saved = get_option(KRR_PORTAL_OPTION, array());
    if (!is_array($saved)) {
        $saved = array();
    }
    return wp_parse_args($saved, krr_portal_default_settings());
}

function krr_portal_sanitize_url($url) {
    $clean = esc_url_raw(trim((string) $url), array('https', 'http'));
    return untrailingslashit($clean);
}

function krr_portal_sanitize_settings($input) {
    $defaults = krr_portal_default_settings();
    $portal_url = isset($input['portal_url']) ? krr_portal_sanitize_url($input['portal_url']) : $defaults['portal_url'];
    if (empty($portal_url)) {
        $portal_url = $defaults['portal_url'];
    }
    $height = isset($input['default_height']) ? sanitize_text_field($input['default_height']) : $defaults['default_height'];
    if (!preg_match('/^\d{3,4}(px|vh|%)$/', $height)) {
        $height = $defaults['default_height'];
    }
    $lang = (isset($input['default_lang']) && $input['default_lang'] === 'fr') ? 'fr' : 'en';
    return array(
        'portal_url'     => $portal_url,
        'default_height' => $height,
        'default_lang'   => $lang,
        'sandbox_mode'   => !empty($input['sandbox_mode']) ? '1' : '0',
    );
}

add_action('admin_menu', function () {
    add_options_page(
        'KRR Global School Portal',
        'KRR Global Portal',
        'manage_options',
        'krr-global-portal',
        'krr_portal_render_settings_page'
    );
});

add_action('admin_init', function () {
    register_setting('krr_portal_settings_group', KRR_PORTAL_OPTION, 'krr_portal_sanitize_settings');
});

function krr_portal_render_settings_page() {
    if (!current_user_can('manage_options')) {
        return;
    }
    $opts = krr_portal_get_settings();
    ?>
    <div class="wrap">
        <h1>KRR Global School Portal &amp; Virtual Classroom</h1>
        <p>Connect your WordPress site to your deployed KRR Global app (hosted on Vercel, Netlify, or your Node.js server).</p>
        <form method="post" action="options.php">
            <?php settings_fields('krr_portal_settings_group'); ?>
            <table class="form-table" role="presentation">
                <tr>
                    <th scope="row"><label for="krr_portal_url">Live App URL (HTTPS)</label></th>
                    <td>
                        <input name="<?php echo esc_attr(KRR_PORTAL_OPTION); ?>[portal_url]" id="krr_portal_url" type="url" class="regular-text" value="<?php echo esc_attr($opts['portal_url']); ?>" required />
                        <p class="description">Example: <code>https://your-school.vercel.app</code> or <code>https://your-school.netlify.app</code> (no trailing slash).</p>
                    </td>
                </tr>
                <tr>
                    <th scope="row"><label for="krr_default_height">Default Embed Height</label></th>
                    <td>
                        <input name="<?php echo esc_attr(KRR_PORTAL_OPTION); ?>[default_height]" id="krr_default_height" type="text" class="small-text" value="<?php echo esc_attr($opts['default_height']); ?>" />
                        <p class="description">Examples: <code>780px</code>, <code>85vh</code>.</p>
                    </td>
                </tr>
                <tr>
                    <th scope="row"><label for="krr_default_lang">Default Language</label></th>
                    <td>
                        <select name="<?php echo esc_attr(KRR_PORTAL_OPTION); ?>[default_lang]" id="krr_default_lang">
                            <option value="en" <?php selected($opts['default_lang'], 'en'); ?>>English</option>
                            <option value="fr" <?php selected($opts['default_lang'], 'fr'); ?>>Français</option>
                        </select>
                    </td>
                </tr>
            </table>
            <?php submit_button('Save Portal Settings'); ?>
        </form>

        <hr />
        <h2>Available Shortcodes</h2>
        <ul>
            <li><code>[krr_school_portal]</code> — Embeds the full portal login &amp; dashboard. Optional: <code>view="login" height="780px"</code></li>
            <li><code>[krr_virtual_classroom]</code> — Opens the Virtual Classroom experience directly.</li>
            <li><code>[krr_verify_report_card]</code> — Embeds the official QR Report Card Verifier.</li>
            <li><code>[krr_portal_button label="Open School Portal" path="/login"]</code> — Displays a crisp launch button (recommended for Safari / mobile login).</li>
        </ul>
    </div>
    <?php
}

function krr_portal_build_iframe($path, $height, $title) {
    $opts = krr_portal_get_settings();
    $base = krr_portal_sanitize_url($opts['portal_url']);
    if (empty($base)) {
        return '<p>' . esc_html__('KRR Global Portal URL is not configured yet.', 'krr-global-portal') . '</p>';
    }
    $clean_height = preg_match('/^\d{3,4}(px|vh|%)$/', (string) $height) ? $height : $opts['default_height'];
    $safe_path = '/' . ltrim((string) $path, '/');
    $src = esc_url($base . $safe_path);

    ob_start();
    ?>
    <div class="krr-global-embed-wrap" style="width:100%;max-width:100%;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;background:#ffffff;">
        <iframe
            src="<?php echo $src; ?>"
            title="<?php echo esc_attr($title); ?>"
            style="width:100%;height:<?php echo esc_attr($clean_height); ?>;border:0;display:block;"
            allow="camera; microphone; display-capture; fullscreen; clipboard-write; autoplay"
            allowfullscreen
            loading="lazy"
            referrerpolicy="strict-origin-when-cross-origin"
        ></iframe>
        <div style="padding:8px 12px;background:#f8fafc;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#475569;">
            <span><?php echo esc_html($title); ?></span>
            <a href="<?php echo $src; ?>" target="_blank" rel="noopener noreferrer" style="color:#1d4ed8;font-weight:600;text-decoration:none;">
                <?php echo esc_html__('Open Full Screen ↗', 'krr-global-portal'); ?>
            </a>
        </div>
    </div>
    <?php
    return ob_get_clean();
}

add_shortcode('krr_school_portal', function ($atts) {
    $opts = krr_portal_get_settings();
    $a = shortcode_atts(array(
        'view'   => 'login',
        'height' => $opts['default_height'],
    ), $atts);
    $allowed_views = array(
        'home'      => '/',
        'login'     => '/login',
        'pricing'   => '/pricing',
        'resources' => '/resources',
        'verify'    => '/verify',
    );
    $view_key = sanitize_key($a['view']);
    $path = isset($allowed_views[$view_key]) ? $allowed_views[$view_key] : '/login';
    return krr_portal_build_iframe($path, $a['height'], 'KRR Global School Portal');
});

add_shortcode('krr_virtual_classroom', function ($atts) {
    $opts = krr_portal_get_settings();
    $a = shortcode_atts(array(
        'height' => $opts['default_height'],
    ), $atts);
    return krr_portal_build_iframe('/login', $a['height'], 'KRR Global Virtual Classroom');
});

add_shortcode('krr_verify_report_card', function ($atts) {
    $opts = krr_portal_get_settings();
    $a = shortcode_atts(array(
        'height' => '640px',
    ), $atts);
    return krr_portal_build_iframe('/verify', $a['height'], 'Official Report Card Verification');
});

add_shortcode('krr_portal_button', function ($atts) {
    $opts = krr_portal_get_settings();
    $base = krr_portal_sanitize_url($opts['portal_url']);
    $a = shortcode_atts(array(
        'label' => 'Open School Portal',
        'path'  => '/login',
        'color' => '#1d4ed8',
    ), $atts);
    $safe_path = '/' . ltrim((string) $a['path'], '/');
    $href = esc_url($base . $safe_path);
    $color = preg_match('/^#[0-9a-fA-F]{6}$/', $a['color']) ? $a['color'] : '#1d4ed8';
    return sprintf(
        '<a href="%s" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:8px;padding:12px 22px;border-radius:10px;background:%s;color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;">%s</a>',
        $href,
        esc_attr($color),
        esc_html($a['label'])
    );
});

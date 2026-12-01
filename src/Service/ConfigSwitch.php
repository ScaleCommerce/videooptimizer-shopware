<?php declare(strict_types=1);

namespace ScaleCommerce\VideoOptimizer\Service;

/**
 * Reads a stored bool setting that defaults to on. The admin stores a real boolean, but
 * `system:config:set <key> false` without `--json` stores the string "false" and `… ""` an empty string.
 * Off: false, "false", "0", "off", "no", 0. Unset, empty, blank or unparseable values keep the default (on),
 * which matters for the security switch blockPrivateNetworks.
 *
 * @internal
 */
final class ConfigSwitch
{
    public static function isOn(mixed $value): bool
    {
        if ($value === null || (\is_string($value) && trim($value) === '')) {
            return true;
        }

        return filter_var($value, \FILTER_VALIDATE_BOOLEAN, \FILTER_NULL_ON_FAILURE) !== false;
    }
}

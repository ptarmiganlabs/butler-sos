# Config Visualisation: "Download YAML" Saves the File Unchanged

The **Download YAML** button on the config visualisation page now saves exactly the YAML that the page
shows. Until now, many values were changed in the downloaded file `config.yaml`. The page itself showed
them correctly.

This is fixed in the first release after 15.9.2. Butler SOS 10.2.0 to 15.9.2 are affected. No setting is
added or changed.

---

## What was wrong in the file

| In the configuration         | In the downloaded file                 |
| ---------------------------- | -------------------------------------- |
| `'*'`                        | `&#x27;*&#x27;`                        |
| `http://server/?a=1&b=2`     | `http://server/?a&#x3D;1&amp;b&#x3D;2` |
| `INTERNAL\sa_api`            | `INTERNALsa_api`                       |
| `C:\ProgramData\Qlik\Sense`  | `C:ProgramDataQlikSense`               |
| `>-` (start of a long value) | `&gt;-`                                |

Quotes, `&`, `=`, `<`, `>` and backslashes were affected, so almost every real configuration was.

Some values stopped the page from working. With a path such as `D:\users\qlik` in the configuration, the
page showed no configuration at all when it was opened, and the buttons did nothing. The browser's console
had an error such as `Invalid Unicode escape sequence`. This is fixed too.

---

## What you may need to do

- **Download the file again** if you have saved one from an earlier version, for example as a backup or as
  documentation. Do not use the old file as a configuration file: Butler SOS may fail to read it, or read
  it with wrong values.
- **Check your configuration file** if you have already made it from such a download. Search it for `&#x`,
  `&amp;`, `&quot;`, `&lt;` and `&gt;`, and check that Windows paths and user names with a domain still
  have their backslashes.

---

## Masked values are also masked in the file

`Butler-SOS.configVisualisation.obfuscate` works as before, for the page and for the file. When it is
`true`, its default, passwords, tokens and other sensitive values are masked with `**********` in the
downloaded file too. Such a file is useful as documentation, or when you ask for help, but Butler SOS
can't run with it until you have filled in the masked values.

When it is `false`, the file holds every credential in the configuration. Store it as safely as the
configuration file itself.

The file never has the comments of your configuration file, as it is made from the settings that Butler
SOS has read.

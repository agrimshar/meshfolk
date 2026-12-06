-- Tags in scripts that use combining marks. Until now a tag held letters and digits only, and
-- the app dropped everything else, so "विकास" (Devanagari, whose vowel signs are marks) was
-- stored as "वकस".
--
-- The rule now, the same in src/lib/tagRule.ts (the app) and supabase/functions/ai/tagRule.ts
-- (the `ai` function): a tag is 1 to 30 code points; the first is a letter or a digit; after it
-- come letters, digits, combining marks, + # . and single hyphens; it never ends with a hyphen.
--
-- Letters and digits are the Unicode categories L and N; marks are the visible combining marks
-- (Mn and Mc, not default ignorable), so no emoji keycap or emoji variation selector gets in.
--
-- CHANGE: letters, digits and marks are explicit lists, private.tag_letters_and_digits() and
-- private.tag_marks(), written by scripts/tag-chars.mjs from Node's Unicode data, the same lists
-- the app and the function use. Postgres has no \p{M}, and [[:alnum:]] follows the database's
-- locale provider: with ICU (this stack) it is the categories L and Nd of the ICU build; with a
-- C library locale it is that library's alpha class plus digits (Unicode Alphabetic: also some
-- marks, such as Devanagari vowel signs, and circled letters, but no virama); with the C locale
-- it is ASCII only. The lists hold only characters that toLowerCase() keeps, so a tag is lower
-- case by construction and "t = lower(t)", whose case tables follow the locale too, is no longer
-- part of the check. The rule no longer depends on the database's locale.
--
-- Every tag valid before on this stack stays valid and keeps its spelling: the lists hold every
-- character the old rule accepted here (tests/backend/tag-rule.test.ts compares the two rules on
-- every code point). No function signature changes.

-- tag chars: begin (written by scripts/tag-chars.mjs --write; do not edit by hand)
-- The two lists of src/lib/tagRule.ts (Unicode 17.0) as the bodies of regular expression
-- brackets: \uXXXX and \UXXXXXXXX escapes, "-" between the ends of a range. Dollar quoted,
-- so standard_conforming_strings does not matter.
-- Letters and digits (L, N) that toLowerCase() keeps.
create or replace function private.tag_letters_and_digits()
returns text
language sql
immutable
parallel safe
set search_path = ''
as $fn$
  select $c$\u0030-\u0039\u0061-\u007A\u00AA\u00B2-\u00B3\u00B5\u00B9-\u00BA$c$
      || $c$\u00BC-\u00BE\u00DF-\u00F6\u00F8-\u00FF\u0101\u0103\u0105$c$
      || $c$\u0107\u0109\u010B\u010D\u010F\u0111$c$
      || $c$\u0113\u0115\u0117\u0119\u011B\u011D$c$
      || $c$\u011F\u0121\u0123\u0125\u0127\u0129$c$
      || $c$\u012B\u012D\u012F\u0131\u0133\u0135$c$
      || $c$\u0137-\u0138\u013A\u013C\u013E\u0140\u0142$c$
      || $c$\u0144\u0146\u0148-\u0149\u014B\u014D\u014F$c$
      || $c$\u0151\u0153\u0155\u0157\u0159\u015B$c$
      || $c$\u015D\u015F\u0161\u0163\u0165\u0167$c$
      || $c$\u0169\u016B\u016D\u016F\u0171\u0173$c$
      || $c$\u0175\u0177\u017A\u017C\u017E-\u0180\u0183$c$
      || $c$\u0185\u0188\u018C-\u018D\u0192\u0195\u0199-\u019B$c$
      || $c$\u019E\u01A1\u01A3\u01A5\u01A8\u01AA-\u01AB$c$
      || $c$\u01AD\u01B0\u01B4\u01B6\u01B9-\u01BB\u01BD-\u01C3$c$
      || $c$\u01C6\u01C9\u01CC\u01CE\u01D0\u01D2$c$
      || $c$\u01D4\u01D6\u01D8\u01DA\u01DC-\u01DD\u01DF$c$
      || $c$\u01E1\u01E3\u01E5\u01E7\u01E9\u01EB$c$
      || $c$\u01ED\u01EF-\u01F0\u01F3\u01F5\u01F9\u01FB$c$
      || $c$\u01FD\u01FF\u0201\u0203\u0205\u0207$c$
      || $c$\u0209\u020B\u020D\u020F\u0211\u0213$c$
      || $c$\u0215\u0217\u0219\u021B\u021D\u021F$c$
      || $c$\u0221\u0223\u0225\u0227\u0229\u022B$c$
      || $c$\u022D\u022F\u0231\u0233-\u0239\u023C\u023F-\u0240$c$
      || $c$\u0242\u0247\u0249\u024B\u024D\u024F-\u02C1$c$
      || $c$\u02C6-\u02D1\u02E0-\u02E4\u02EC\u02EE\u0371\u0373-\u0374$c$
      || $c$\u0377\u037A-\u037D\u0390\u03AC-\u03CE\u03D0-\u03D7\u03D9$c$
      || $c$\u03DB\u03DD\u03DF\u03E1\u03E3\u03E5$c$
      || $c$\u03E7\u03E9\u03EB\u03ED\u03EF-\u03F3\u03F5$c$
      || $c$\u03F8\u03FB-\u03FC\u0430-\u045F\u0461\u0463\u0465$c$
      || $c$\u0467\u0469\u046B\u046D\u046F\u0471$c$
      || $c$\u0473\u0475\u0477\u0479\u047B\u047D$c$
      || $c$\u047F\u0481\u048B\u048D\u048F\u0491$c$
      || $c$\u0493\u0495\u0497\u0499\u049B\u049D$c$
      || $c$\u049F\u04A1\u04A3\u04A5\u04A7\u04A9$c$
      || $c$\u04AB\u04AD\u04AF\u04B1\u04B3\u04B5$c$
      || $c$\u04B7\u04B9\u04BB\u04BD\u04BF\u04C2$c$
      || $c$\u04C4\u04C6\u04C8\u04CA\u04CC\u04CE-\u04CF$c$
      || $c$\u04D1\u04D3\u04D5\u04D7\u04D9\u04DB$c$
      || $c$\u04DD\u04DF\u04E1\u04E3\u04E5\u04E7$c$
      || $c$\u04E9\u04EB\u04ED\u04EF\u04F1\u04F3$c$
      || $c$\u04F5\u04F7\u04F9\u04FB\u04FD\u04FF$c$
      || $c$\u0501\u0503\u0505\u0507\u0509\u050B$c$
      || $c$\u050D\u050F\u0511\u0513\u0515\u0517$c$
      || $c$\u0519\u051B\u051D\u051F\u0521\u0523$c$
      || $c$\u0525\u0527\u0529\u052B\u052D\u052F$c$
      || $c$\u0559\u0560-\u0588\u05D0-\u05EA\u05EF-\u05F2\u0620-\u064A\u0660-\u0669$c$
      || $c$\u066E-\u066F\u0671-\u06D3\u06D5\u06E5-\u06E6\u06EE-\u06FC\u06FF$c$
      || $c$\u0710\u0712-\u072F\u074D-\u07A5\u07B1\u07C0-\u07EA\u07F4-\u07F5$c$
      || $c$\u07FA\u0800-\u0815\u081A\u0824\u0828\u0840-\u0858$c$
      || $c$\u0860-\u086A\u0870-\u0887\u0889-\u088F\u08A0-\u08C9\u0904-\u0939\u093D$c$
      || $c$\u0950\u0958-\u0961\u0966-\u096F\u0971-\u0980\u0985-\u098C\u098F-\u0990$c$
      || $c$\u0993-\u09A8\u09AA-\u09B0\u09B2\u09B6-\u09B9\u09BD\u09CE$c$
      || $c$\u09DC-\u09DD\u09DF-\u09E1\u09E6-\u09F1\u09F4-\u09F9\u09FC\u0A05-\u0A0A$c$
      || $c$\u0A0F-\u0A10\u0A13-\u0A28\u0A2A-\u0A30\u0A32-\u0A33\u0A35-\u0A36\u0A38-\u0A39$c$
      || $c$\u0A59-\u0A5C\u0A5E\u0A66-\u0A6F\u0A72-\u0A74\u0A85-\u0A8D\u0A8F-\u0A91$c$
      || $c$\u0A93-\u0AA8\u0AAA-\u0AB0\u0AB2-\u0AB3\u0AB5-\u0AB9\u0ABD\u0AD0$c$
      || $c$\u0AE0-\u0AE1\u0AE6-\u0AEF\u0AF9\u0B05-\u0B0C\u0B0F-\u0B10\u0B13-\u0B28$c$
      || $c$\u0B2A-\u0B30\u0B32-\u0B33\u0B35-\u0B39\u0B3D\u0B5C-\u0B5D\u0B5F-\u0B61$c$
      || $c$\u0B66-\u0B6F\u0B71-\u0B77\u0B83\u0B85-\u0B8A\u0B8E-\u0B90\u0B92-\u0B95$c$
      || $c$\u0B99-\u0B9A\u0B9C\u0B9E-\u0B9F\u0BA3-\u0BA4\u0BA8-\u0BAA\u0BAE-\u0BB9$c$
      || $c$\u0BD0\u0BE6-\u0BF2\u0C05-\u0C0C\u0C0E-\u0C10\u0C12-\u0C28\u0C2A-\u0C39$c$
      || $c$\u0C3D\u0C58-\u0C5A\u0C5C-\u0C5D\u0C60-\u0C61\u0C66-\u0C6F\u0C78-\u0C7E$c$
      || $c$\u0C80\u0C85-\u0C8C\u0C8E-\u0C90\u0C92-\u0CA8\u0CAA-\u0CB3\u0CB5-\u0CB9$c$
      || $c$\u0CBD\u0CDC-\u0CDE\u0CE0-\u0CE1\u0CE6-\u0CEF\u0CF1-\u0CF2\u0D04-\u0D0C$c$
      || $c$\u0D0E-\u0D10\u0D12-\u0D3A\u0D3D\u0D4E\u0D54-\u0D56\u0D58-\u0D61$c$
      || $c$\u0D66-\u0D78\u0D7A-\u0D7F\u0D85-\u0D96\u0D9A-\u0DB1\u0DB3-\u0DBB\u0DBD$c$
      || $c$\u0DC0-\u0DC6\u0DE6-\u0DEF\u0E01-\u0E30\u0E32-\u0E33\u0E40-\u0E46\u0E50-\u0E59$c$
      || $c$\u0E81-\u0E82\u0E84\u0E86-\u0E8A\u0E8C-\u0EA3\u0EA5\u0EA7-\u0EB0$c$
      || $c$\u0EB2-\u0EB3\u0EBD\u0EC0-\u0EC4\u0EC6\u0ED0-\u0ED9\u0EDC-\u0EDF$c$
      || $c$\u0F00\u0F20-\u0F33\u0F40-\u0F47\u0F49-\u0F6C\u0F88-\u0F8C\u1000-\u102A$c$
      || $c$\u103F-\u1049\u1050-\u1055\u105A-\u105D\u1061\u1065-\u1066\u106E-\u1070$c$
      || $c$\u1075-\u1081\u108E\u1090-\u1099\u10D0-\u10FA\u10FC-\u1248\u124A-\u124D$c$
      || $c$\u1250-\u1256\u1258\u125A-\u125D\u1260-\u1288\u128A-\u128D\u1290-\u12B0$c$
      || $c$\u12B2-\u12B5\u12B8-\u12BE\u12C0\u12C2-\u12C5\u12C8-\u12D6\u12D8-\u1310$c$
      || $c$\u1312-\u1315\u1318-\u135A\u1369-\u137C\u1380-\u138F\u13F8-\u13FD\u1401-\u166C$c$
      || $c$\u166F-\u167F\u1681-\u169A\u16A0-\u16EA\u16EE-\u16F8\u1700-\u1711\u171F-\u1731$c$
      || $c$\u1740-\u1751\u1760-\u176C\u176E-\u1770\u1780-\u17B3\u17D7\u17DC$c$
      || $c$\u17E0-\u17E9\u17F0-\u17F9\u1810-\u1819\u1820-\u1878\u1880-\u1884\u1887-\u18A8$c$
      || $c$\u18AA\u18B0-\u18F5\u1900-\u191E\u1946-\u196D\u1970-\u1974\u1980-\u19AB$c$
      || $c$\u19B0-\u19C9\u19D0-\u19DA\u1A00-\u1A16\u1A20-\u1A54\u1A80-\u1A89\u1A90-\u1A99$c$
      || $c$\u1AA7\u1B05-\u1B33\u1B45-\u1B4C\u1B50-\u1B59\u1B83-\u1BA0\u1BAE-\u1BE5$c$
      || $c$\u1C00-\u1C23\u1C40-\u1C49\u1C4D-\u1C7D\u1C80-\u1C88\u1C8A\u1CE9-\u1CEC$c$
      || $c$\u1CEE-\u1CF3\u1CF5-\u1CF6\u1CFA\u1D00-\u1DBF\u1E01\u1E03$c$
      || $c$\u1E05\u1E07\u1E09\u1E0B\u1E0D\u1E0F$c$
      || $c$\u1E11\u1E13\u1E15\u1E17\u1E19\u1E1B$c$
      || $c$\u1E1D\u1E1F\u1E21\u1E23\u1E25\u1E27$c$
      || $c$\u1E29\u1E2B\u1E2D\u1E2F\u1E31\u1E33$c$
      || $c$\u1E35\u1E37\u1E39\u1E3B\u1E3D\u1E3F$c$
      || $c$\u1E41\u1E43\u1E45\u1E47\u1E49\u1E4B$c$
      || $c$\u1E4D\u1E4F\u1E51\u1E53\u1E55\u1E57$c$
      || $c$\u1E59\u1E5B\u1E5D\u1E5F\u1E61\u1E63$c$
      || $c$\u1E65\u1E67\u1E69\u1E6B\u1E6D\u1E6F$c$
      || $c$\u1E71\u1E73\u1E75\u1E77\u1E79\u1E7B$c$
      || $c$\u1E7D\u1E7F\u1E81\u1E83\u1E85\u1E87$c$
      || $c$\u1E89\u1E8B\u1E8D\u1E8F\u1E91\u1E93$c$
      || $c$\u1E95-\u1E9D\u1E9F\u1EA1\u1EA3\u1EA5\u1EA7$c$
      || $c$\u1EA9\u1EAB\u1EAD\u1EAF\u1EB1\u1EB3$c$
      || $c$\u1EB5\u1EB7\u1EB9\u1EBB\u1EBD\u1EBF$c$
      || $c$\u1EC1\u1EC3\u1EC5\u1EC7\u1EC9\u1ECB$c$
      || $c$\u1ECD\u1ECF\u1ED1\u1ED3\u1ED5\u1ED7$c$
      || $c$\u1ED9\u1EDB\u1EDD\u1EDF\u1EE1\u1EE3$c$
      || $c$\u1EE5\u1EE7\u1EE9\u1EEB\u1EED\u1EEF$c$
      || $c$\u1EF1\u1EF3\u1EF5\u1EF7\u1EF9\u1EFB$c$
      || $c$\u1EFD\u1EFF-\u1F07\u1F10-\u1F15\u1F20-\u1F27\u1F30-\u1F37\u1F40-\u1F45$c$
      || $c$\u1F50-\u1F57\u1F60-\u1F67\u1F70-\u1F7D\u1F80-\u1F87\u1F90-\u1F97\u1FA0-\u1FA7$c$
      || $c$\u1FB0-\u1FB4\u1FB6-\u1FB7\u1FBE\u1FC2-\u1FC4\u1FC6-\u1FC7\u1FD0-\u1FD3$c$
      || $c$\u1FD6-\u1FD7\u1FE0-\u1FE7\u1FF2-\u1FF4\u1FF6-\u1FF7\u2070-\u2071\u2074-\u2079$c$
      || $c$\u207F-\u2089\u2090-\u209C\u2102\u2107\u210A-\u2113\u2115$c$
      || $c$\u2119-\u211D\u2124\u2128\u212C-\u212D\u212F-\u2131\u2133-\u2139$c$
      || $c$\u213C-\u213F\u2145-\u2149\u214E\u2150-\u215F\u2170-\u2182\u2184-\u2189$c$
      || $c$\u2460-\u249B\u24EA-\u24FF\u2776-\u2793\u2C30-\u2C5F\u2C61\u2C65-\u2C66$c$
      || $c$\u2C68\u2C6A\u2C6C\u2C71\u2C73-\u2C74\u2C76-\u2C7D$c$
      || $c$\u2C81\u2C83\u2C85\u2C87\u2C89\u2C8B$c$
      || $c$\u2C8D\u2C8F\u2C91\u2C93\u2C95\u2C97$c$
      || $c$\u2C99\u2C9B\u2C9D\u2C9F\u2CA1\u2CA3$c$
      || $c$\u2CA5\u2CA7\u2CA9\u2CAB\u2CAD\u2CAF$c$
      || $c$\u2CB1\u2CB3\u2CB5\u2CB7\u2CB9\u2CBB$c$
      || $c$\u2CBD\u2CBF\u2CC1\u2CC3\u2CC5\u2CC7$c$
      || $c$\u2CC9\u2CCB\u2CCD\u2CCF\u2CD1\u2CD3$c$
      || $c$\u2CD5\u2CD7\u2CD9\u2CDB\u2CDD\u2CDF$c$
      || $c$\u2CE1\u2CE3-\u2CE4\u2CEC\u2CEE\u2CF3\u2CFD$c$
      || $c$\u2D00-\u2D25\u2D27\u2D2D\u2D30-\u2D67\u2D6F\u2D80-\u2D96$c$
      || $c$\u2DA0-\u2DA6\u2DA8-\u2DAE\u2DB0-\u2DB6\u2DB8-\u2DBE\u2DC0-\u2DC6\u2DC8-\u2DCE$c$
      || $c$\u2DD0-\u2DD6\u2DD8-\u2DDE\u2E2F\u3005-\u3007\u3021-\u3029\u3031-\u3035$c$
      || $c$\u3038-\u303C\u3041-\u3096\u309D-\u309F\u30A1-\u30FA\u30FC-\u30FF\u3105-\u312F$c$
      || $c$\u3131-\u318E\u3192-\u3195\u31A0-\u31BF\u31F0-\u31FF\u3220-\u3229\u3248-\u324F$c$
      || $c$\u3251-\u325F\u3280-\u3289\u32B1-\u32BF\u3400-\u4DBF\u4E00-\uA48C\uA4D0-\uA4FD$c$
      || $c$\uA500-\uA60C\uA610-\uA62B\uA641\uA643\uA645\uA647$c$
      || $c$\uA649\uA64B\uA64D\uA64F\uA651\uA653$c$
      || $c$\uA655\uA657\uA659\uA65B\uA65D\uA65F$c$
      || $c$\uA661\uA663\uA665\uA667\uA669\uA66B$c$
      || $c$\uA66D-\uA66E\uA67F\uA681\uA683\uA685\uA687$c$
      || $c$\uA689\uA68B\uA68D\uA68F\uA691\uA693$c$
      || $c$\uA695\uA697\uA699\uA69B-\uA69D\uA6A0-\uA6EF\uA717-\uA71F$c$
      || $c$\uA723\uA725\uA727\uA729\uA72B\uA72D$c$
      || $c$\uA72F-\uA731\uA733\uA735\uA737\uA739\uA73B$c$
      || $c$\uA73D\uA73F\uA741\uA743\uA745\uA747$c$
      || $c$\uA749\uA74B\uA74D\uA74F\uA751\uA753$c$
      || $c$\uA755\uA757\uA759\uA75B\uA75D\uA75F$c$
      || $c$\uA761\uA763\uA765\uA767\uA769\uA76B$c$
      || $c$\uA76D\uA76F-\uA778\uA77A\uA77C\uA77F\uA781$c$
      || $c$\uA783\uA785\uA787-\uA788\uA78C\uA78E-\uA78F\uA791$c$
      || $c$\uA793-\uA795\uA797\uA799\uA79B\uA79D\uA79F$c$
      || $c$\uA7A1\uA7A3\uA7A5\uA7A7\uA7A9\uA7AF$c$
      || $c$\uA7B5\uA7B7\uA7B9\uA7BB\uA7BD\uA7BF$c$
      || $c$\uA7C1\uA7C3\uA7C8\uA7CA\uA7CD\uA7CF$c$
      || $c$\uA7D1\uA7D3\uA7D5\uA7D7\uA7D9\uA7DB$c$
      || $c$\uA7F1-\uA7F4\uA7F6-\uA801\uA803-\uA805\uA807-\uA80A\uA80C-\uA822\uA830-\uA835$c$
      || $c$\uA840-\uA873\uA882-\uA8B3\uA8D0-\uA8D9\uA8F2-\uA8F7\uA8FB\uA8FD-\uA8FE$c$
      || $c$\uA900-\uA925\uA930-\uA946\uA960-\uA97C\uA984-\uA9B2\uA9CF-\uA9D9\uA9E0-\uA9E4$c$
      || $c$\uA9E6-\uA9FE\uAA00-\uAA28\uAA40-\uAA42\uAA44-\uAA4B\uAA50-\uAA59\uAA60-\uAA76$c$
      || $c$\uAA7A\uAA7E-\uAAAF\uAAB1\uAAB5-\uAAB6\uAAB9-\uAABD\uAAC0$c$
      || $c$\uAAC2\uAADB-\uAADD\uAAE0-\uAAEA\uAAF2-\uAAF4\uAB01-\uAB06\uAB09-\uAB0E$c$
      || $c$\uAB11-\uAB16\uAB20-\uAB26\uAB28-\uAB2E\uAB30-\uAB5A\uAB5C-\uAB69\uAB70-\uABE2$c$
      || $c$\uABF0-\uABF9\uAC00-\uD7A3\uD7B0-\uD7C6\uD7CB-\uD7FB\uF900-\uFA6D\uFA70-\uFAD9$c$
      || $c$\uFB00-\uFB06\uFB13-\uFB17\uFB1D\uFB1F-\uFB28\uFB2A-\uFB36\uFB38-\uFB3C$c$
      || $c$\uFB3E\uFB40-\uFB41\uFB43-\uFB44\uFB46-\uFBB1\uFBD3-\uFD3D\uFD50-\uFD8F$c$
      || $c$\uFD92-\uFDC7\uFDF0-\uFDFB\uFE70-\uFE74\uFE76-\uFEFC\uFF10-\uFF19\uFF41-\uFF5A$c$
      || $c$\uFF66-\uFFBE\uFFC2-\uFFC7\uFFCA-\uFFCF\uFFD2-\uFFD7\uFFDA-\uFFDC\U00010000-\U0001000B$c$
      || $c$\U0001000D-\U00010026\U00010028-\U0001003A\U0001003C-\U0001003D\U0001003F-\U0001004D\U00010050-\U0001005D\U00010080-\U000100FA$c$
      || $c$\U00010107-\U00010133\U00010140-\U00010178\U0001018A-\U0001018B\U00010280-\U0001029C\U000102A0-\U000102D0\U000102E1-\U000102FB$c$
      || $c$\U00010300-\U00010323\U0001032D-\U0001034A\U00010350-\U00010375\U00010380-\U0001039D\U000103A0-\U000103C3\U000103C8-\U000103CF$c$
      || $c$\U000103D1-\U000103D5\U00010428-\U0001049D\U000104A0-\U000104A9\U000104D8-\U000104FB\U00010500-\U00010527\U00010530-\U00010563$c$
      || $c$\U00010597-\U000105A1\U000105A3-\U000105B1\U000105B3-\U000105B9\U000105BB-\U000105BC\U000105C0-\U000105F3\U00010600-\U00010736$c$
      || $c$\U00010740-\U00010755\U00010760-\U00010767\U00010780-\U00010785\U00010787-\U000107B0\U000107B2-\U000107BA\U00010800-\U00010805$c$
      || $c$\U00010808\U0001080A-\U00010835\U00010837-\U00010838\U0001083C\U0001083F-\U00010855\U00010858-\U00010876$c$
      || $c$\U00010879-\U0001089E\U000108A7-\U000108AF\U000108E0-\U000108F2\U000108F4-\U000108F5\U000108FB-\U0001091B\U00010920-\U00010939$c$
      || $c$\U00010940-\U00010959\U00010980-\U000109B7\U000109BC-\U000109CF\U000109D2-\U00010A00\U00010A10-\U00010A13\U00010A15-\U00010A17$c$
      || $c$\U00010A19-\U00010A35\U00010A40-\U00010A48\U00010A60-\U00010A7E\U00010A80-\U00010A9F\U00010AC0-\U00010AC7\U00010AC9-\U00010AE4$c$
      || $c$\U00010AEB-\U00010AEF\U00010B00-\U00010B35\U00010B40-\U00010B55\U00010B58-\U00010B72\U00010B78-\U00010B91\U00010BA9-\U00010BAF$c$
      || $c$\U00010C00-\U00010C48\U00010CC0-\U00010CF2\U00010CFA-\U00010D23\U00010D30-\U00010D39\U00010D40-\U00010D4F\U00010D6F-\U00010D85$c$
      || $c$\U00010E60-\U00010E7E\U00010E80-\U00010EA9\U00010EB0-\U00010EB1\U00010EC2-\U00010EC7\U00010F00-\U00010F27\U00010F30-\U00010F45$c$
      || $c$\U00010F51-\U00010F54\U00010F70-\U00010F81\U00010FB0-\U00010FCB\U00010FE0-\U00010FF6\U00011003-\U00011037\U00011052-\U0001106F$c$
      || $c$\U00011071-\U00011072\U00011075\U00011083-\U000110AF\U000110D0-\U000110E8\U000110F0-\U000110F9\U00011103-\U00011126$c$
      || $c$\U00011136-\U0001113F\U00011144\U00011147\U00011150-\U00011172\U00011176\U00011183-\U000111B2$c$
      || $c$\U000111C1-\U000111C4\U000111D0-\U000111DA\U000111DC\U000111E1-\U000111F4\U00011200-\U00011211\U00011213-\U0001122B$c$
      || $c$\U0001123F-\U00011240\U00011280-\U00011286\U00011288\U0001128A-\U0001128D\U0001128F-\U0001129D\U0001129F-\U000112A8$c$
      || $c$\U000112B0-\U000112DE\U000112F0-\U000112F9\U00011305-\U0001130C\U0001130F-\U00011310\U00011313-\U00011328\U0001132A-\U00011330$c$
      || $c$\U00011332-\U00011333\U00011335-\U00011339\U0001133D\U00011350\U0001135D-\U00011361\U00011380-\U00011389$c$
      || $c$\U0001138B\U0001138E\U00011390-\U000113B5\U000113B7\U000113D1\U000113D3$c$
      || $c$\U00011400-\U00011434\U00011447-\U0001144A\U00011450-\U00011459\U0001145F-\U00011461\U00011480-\U000114AF\U000114C4-\U000114C5$c$
      || $c$\U000114C7\U000114D0-\U000114D9\U00011580-\U000115AE\U000115D8-\U000115DB\U00011600-\U0001162F\U00011644$c$
      || $c$\U00011650-\U00011659\U00011680-\U000116AA\U000116B8\U000116C0-\U000116C9\U000116D0-\U000116E3\U00011700-\U0001171A$c$
      || $c$\U00011730-\U0001173B\U00011740-\U00011746\U00011800-\U0001182B\U000118C0-\U000118F2\U000118FF-\U00011906\U00011909$c$
      || $c$\U0001190C-\U00011913\U00011915-\U00011916\U00011918-\U0001192F\U0001193F\U00011941\U00011950-\U00011959$c$
      || $c$\U000119A0-\U000119A7\U000119AA-\U000119D0\U000119E1\U000119E3\U00011A00\U00011A0B-\U00011A32$c$
      || $c$\U00011A3A\U00011A50\U00011A5C-\U00011A89\U00011A9D\U00011AB0-\U00011AF8\U00011BC0-\U00011BE0$c$
      || $c$\U00011BF0-\U00011BF9\U00011C00-\U00011C08\U00011C0A-\U00011C2E\U00011C40\U00011C50-\U00011C6C\U00011C72-\U00011C8F$c$
      || $c$\U00011D00-\U00011D06\U00011D08-\U00011D09\U00011D0B-\U00011D30\U00011D46\U00011D50-\U00011D59\U00011D60-\U00011D65$c$
      || $c$\U00011D67-\U00011D68\U00011D6A-\U00011D89\U00011D98\U00011DA0-\U00011DA9\U00011DB0-\U00011DDB\U00011DE0-\U00011DE9$c$
      || $c$\U00011EE0-\U00011EF2\U00011F02\U00011F04-\U00011F10\U00011F12-\U00011F33\U00011F50-\U00011F59\U00011FB0$c$
      || $c$\U00011FC0-\U00011FD4\U00012000-\U00012399\U00012400-\U0001246E\U00012480-\U00012543\U00012F90-\U00012FF0\U00013000-\U0001342F$c$
      || $c$\U00013441-\U00013446\U00013460-\U000143FA\U00014400-\U00014646\U00016100-\U0001611D\U00016130-\U00016139\U00016800-\U00016A38$c$
      || $c$\U00016A40-\U00016A5E\U00016A60-\U00016A69\U00016A70-\U00016ABE\U00016AC0-\U00016AC9\U00016AD0-\U00016AED\U00016B00-\U00016B2F$c$
      || $c$\U00016B40-\U00016B43\U00016B50-\U00016B59\U00016B5B-\U00016B61\U00016B63-\U00016B77\U00016B7D-\U00016B8F\U00016D40-\U00016D6C$c$
      || $c$\U00016D70-\U00016D79\U00016E60-\U00016E96\U00016EBB-\U00016ED3\U00016F00-\U00016F4A\U00016F50\U00016F93-\U00016F9F$c$
      || $c$\U00016FE0-\U00016FE1\U00016FE3\U00016FF2-\U00016FF6\U00017000-\U00018CD5\U00018CFF-\U00018D1E\U00018D80-\U00018DF2$c$
      || $c$\U0001AFF0-\U0001AFF3\U0001AFF5-\U0001AFFB\U0001AFFD-\U0001AFFE\U0001B000-\U0001B122\U0001B132\U0001B150-\U0001B152$c$
      || $c$\U0001B155\U0001B164-\U0001B167\U0001B170-\U0001B2FB\U0001BC00-\U0001BC6A\U0001BC70-\U0001BC7C\U0001BC80-\U0001BC88$c$
      || $c$\U0001BC90-\U0001BC99\U0001CCF0-\U0001CCF9\U0001D2C0-\U0001D2D3\U0001D2E0-\U0001D2F3\U0001D360-\U0001D378\U0001D400-\U0001D454$c$
      || $c$\U0001D456-\U0001D49C\U0001D49E-\U0001D49F\U0001D4A2\U0001D4A5-\U0001D4A6\U0001D4A9-\U0001D4AC\U0001D4AE-\U0001D4B9$c$
      || $c$\U0001D4BB\U0001D4BD-\U0001D4C3\U0001D4C5-\U0001D505\U0001D507-\U0001D50A\U0001D50D-\U0001D514\U0001D516-\U0001D51C$c$
      || $c$\U0001D51E-\U0001D539\U0001D53B-\U0001D53E\U0001D540-\U0001D544\U0001D546\U0001D54A-\U0001D550\U0001D552-\U0001D6A5$c$
      || $c$\U0001D6A8-\U0001D6C0\U0001D6C2-\U0001D6DA\U0001D6DC-\U0001D6FA\U0001D6FC-\U0001D714\U0001D716-\U0001D734\U0001D736-\U0001D74E$c$
      || $c$\U0001D750-\U0001D76E\U0001D770-\U0001D788\U0001D78A-\U0001D7A8\U0001D7AA-\U0001D7C2\U0001D7C4-\U0001D7CB\U0001D7CE-\U0001D7FF$c$
      || $c$\U0001DF00-\U0001DF1E\U0001DF25-\U0001DF2A\U0001E030-\U0001E06D\U0001E100-\U0001E12C\U0001E137-\U0001E13D\U0001E140-\U0001E149$c$
      || $c$\U0001E14E\U0001E290-\U0001E2AD\U0001E2C0-\U0001E2EB\U0001E2F0-\U0001E2F9\U0001E4D0-\U0001E4EB\U0001E4F0-\U0001E4F9$c$
      || $c$\U0001E5D0-\U0001E5ED\U0001E5F0-\U0001E5FA\U0001E6C0-\U0001E6DE\U0001E6E0-\U0001E6E2\U0001E6E4-\U0001E6E5\U0001E6E7-\U0001E6ED$c$
      || $c$\U0001E6F0-\U0001E6F4\U0001E6FE-\U0001E6FF\U0001E7E0-\U0001E7E6\U0001E7E8-\U0001E7EB\U0001E7ED-\U0001E7EE\U0001E7F0-\U0001E7FE$c$
      || $c$\U0001E800-\U0001E8C4\U0001E8C7-\U0001E8CF\U0001E922-\U0001E943\U0001E94B\U0001E950-\U0001E959\U0001EC71-\U0001ECAB$c$
      || $c$\U0001ECAD-\U0001ECAF\U0001ECB1-\U0001ECB4\U0001ED01-\U0001ED2D\U0001ED2F-\U0001ED3D\U0001EE00-\U0001EE03\U0001EE05-\U0001EE1F$c$
      || $c$\U0001EE21-\U0001EE22\U0001EE24\U0001EE27\U0001EE29-\U0001EE32\U0001EE34-\U0001EE37\U0001EE39$c$
      || $c$\U0001EE3B\U0001EE42\U0001EE47\U0001EE49\U0001EE4B\U0001EE4D-\U0001EE4F$c$
      || $c$\U0001EE51-\U0001EE52\U0001EE54\U0001EE57\U0001EE59\U0001EE5B\U0001EE5D$c$
      || $c$\U0001EE5F\U0001EE61-\U0001EE62\U0001EE64\U0001EE67-\U0001EE6A\U0001EE6C-\U0001EE72\U0001EE74-\U0001EE77$c$
      || $c$\U0001EE79-\U0001EE7C\U0001EE7E\U0001EE80-\U0001EE89\U0001EE8B-\U0001EE9B\U0001EEA1-\U0001EEA3\U0001EEA5-\U0001EEA9$c$
      || $c$\U0001EEAB-\U0001EEBB\U0001F100-\U0001F10C\U0001FBF0-\U0001FBF9\U00020000-\U0002A6DF\U0002A700-\U0002B81D\U0002B820-\U0002CEAD$c$
      || $c$\U0002CEB0-\U0002EBE0\U0002EBF0-\U0002EE5D\U0002F800-\U0002FA1D\U00030000-\U0003134A\U00031350-\U00033479$c$;
$fn$;

-- Visible combining marks (Mn, Mc; no variation selectors, no enclosing marks).
create or replace function private.tag_marks()
returns text
language sql
immutable
parallel safe
set search_path = ''
as $fn$
  select $c$\u0300-\u034E\u0350-\u036F\u0483-\u0487\u0591-\u05BD\u05BF\u05C1-\u05C2$c$
      || $c$\u05C4-\u05C5\u05C7\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC$c$
      || $c$\u06DF-\u06E4\u06E7-\u06E8\u06EA-\u06ED\u0711\u0730-\u074A\u07A6-\u07B0$c$
      || $c$\u07EB-\u07F3\u07FD\u0816-\u0819\u081B-\u0823\u0825-\u0827\u0829-\u082D$c$
      || $c$\u0859-\u085B\u0897-\u089F\u08CA-\u08E1\u08E3-\u0903\u093A-\u093C\u093E-\u094F$c$
      || $c$\u0951-\u0957\u0962-\u0963\u0981-\u0983\u09BC\u09BE-\u09C4\u09C7-\u09C8$c$
      || $c$\u09CB-\u09CD\u09D7\u09E2-\u09E3\u09FE\u0A01-\u0A03\u0A3C$c$
      || $c$\u0A3E-\u0A42\u0A47-\u0A48\u0A4B-\u0A4D\u0A51\u0A70-\u0A71\u0A75$c$
      || $c$\u0A81-\u0A83\u0ABC\u0ABE-\u0AC5\u0AC7-\u0AC9\u0ACB-\u0ACD\u0AE2-\u0AE3$c$
      || $c$\u0AFA-\u0AFF\u0B01-\u0B03\u0B3C\u0B3E-\u0B44\u0B47-\u0B48\u0B4B-\u0B4D$c$
      || $c$\u0B55-\u0B57\u0B62-\u0B63\u0B82\u0BBE-\u0BC2\u0BC6-\u0BC8\u0BCA-\u0BCD$c$
      || $c$\u0BD7\u0C00-\u0C04\u0C3C\u0C3E-\u0C44\u0C46-\u0C48\u0C4A-\u0C4D$c$
      || $c$\u0C55-\u0C56\u0C62-\u0C63\u0C81-\u0C83\u0CBC\u0CBE-\u0CC4\u0CC6-\u0CC8$c$
      || $c$\u0CCA-\u0CCD\u0CD5-\u0CD6\u0CE2-\u0CE3\u0CF3\u0D00-\u0D03\u0D3B-\u0D3C$c$
      || $c$\u0D3E-\u0D44\u0D46-\u0D48\u0D4A-\u0D4D\u0D57\u0D62-\u0D63\u0D81-\u0D83$c$
      || $c$\u0DCA\u0DCF-\u0DD4\u0DD6\u0DD8-\u0DDF\u0DF2-\u0DF3\u0E31$c$
      || $c$\u0E34-\u0E3A\u0E47-\u0E4E\u0EB1\u0EB4-\u0EBC\u0EC8-\u0ECE\u0F18-\u0F19$c$
      || $c$\u0F35\u0F37\u0F39\u0F3E-\u0F3F\u0F71-\u0F84\u0F86-\u0F87$c$
      || $c$\u0F8D-\u0F97\u0F99-\u0FBC\u0FC6\u102B-\u103E\u1056-\u1059\u105E-\u1060$c$
      || $c$\u1062-\u1064\u1067-\u106D\u1071-\u1074\u1082-\u108D\u108F\u109A-\u109D$c$
      || $c$\u135D-\u135F\u1712-\u1715\u1732-\u1734\u1752-\u1753\u1772-\u1773\u17B6-\u17D3$c$
      || $c$\u17DD\u1885-\u1886\u18A9\u1920-\u192B\u1930-\u193B\u1A17-\u1A1B$c$
      || $c$\u1A55-\u1A5E\u1A60-\u1A7C\u1A7F\u1AB0-\u1ABD\u1ABF-\u1ADD\u1AE0-\u1AEB$c$
      || $c$\u1B00-\u1B04\u1B34-\u1B44\u1B6B-\u1B73\u1B80-\u1B82\u1BA1-\u1BAD\u1BE6-\u1BF3$c$
      || $c$\u1C24-\u1C37\u1CD0-\u1CD2\u1CD4-\u1CE8\u1CED\u1CF4\u1CF7-\u1CF9$c$
      || $c$\u1DC0-\u1DFF\u20D0-\u20DC\u20E1\u20E5-\u20F0\u2CEF-\u2CF1\u2D7F$c$
      || $c$\u2DE0-\u2DFF\u302A-\u302F\u3099-\u309A\uA66F\uA674-\uA67D\uA69E-\uA69F$c$
      || $c$\uA6F0-\uA6F1\uA802\uA806\uA80B\uA823-\uA827\uA82C$c$
      || $c$\uA880-\uA881\uA8B4-\uA8C5\uA8E0-\uA8F1\uA8FF\uA926-\uA92D\uA947-\uA953$c$
      || $c$\uA980-\uA983\uA9B3-\uA9C0\uA9E5\uAA29-\uAA36\uAA43\uAA4C-\uAA4D$c$
      || $c$\uAA7B-\uAA7D\uAAB0\uAAB2-\uAAB4\uAAB7-\uAAB8\uAABE-\uAABF\uAAC1$c$
      || $c$\uAAEB-\uAAEF\uAAF5-\uAAF6\uABE3-\uABEA\uABEC-\uABED\uFB1E\uFE20-\uFE2F$c$
      || $c$\U000101FD\U000102E0\U00010376-\U0001037A\U00010A01-\U00010A03\U00010A05-\U00010A06\U00010A0C-\U00010A0F$c$
      || $c$\U00010A38-\U00010A3A\U00010A3F\U00010AE5-\U00010AE6\U00010D24-\U00010D27\U00010D69-\U00010D6D\U00010EAB-\U00010EAC$c$
      || $c$\U00010EFA-\U00010EFF\U00010F46-\U00010F50\U00010F82-\U00010F85\U00011000-\U00011002\U00011038-\U00011046\U00011070$c$
      || $c$\U00011073-\U00011074\U0001107F-\U00011082\U000110B0-\U000110BA\U000110C2\U00011100-\U00011102\U00011127-\U00011134$c$
      || $c$\U00011145-\U00011146\U00011173\U00011180-\U00011182\U000111B3-\U000111C0\U000111C9-\U000111CC\U000111CE-\U000111CF$c$
      || $c$\U0001122C-\U00011237\U0001123E\U00011241\U000112DF-\U000112EA\U00011300-\U00011303\U0001133B-\U0001133C$c$
      || $c$\U0001133E-\U00011344\U00011347-\U00011348\U0001134B-\U0001134D\U00011357\U00011362-\U00011363\U00011366-\U0001136C$c$
      || $c$\U00011370-\U00011374\U000113B8-\U000113C0\U000113C2\U000113C5\U000113C7-\U000113CA\U000113CC-\U000113D0$c$
      || $c$\U000113D2\U000113E1-\U000113E2\U00011435-\U00011446\U0001145E\U000114B0-\U000114C3\U000115AF-\U000115B5$c$
      || $c$\U000115B8-\U000115C0\U000115DC-\U000115DD\U00011630-\U00011640\U000116AB-\U000116B7\U0001171D-\U0001172B\U0001182C-\U0001183A$c$
      || $c$\U00011930-\U00011935\U00011937-\U00011938\U0001193B-\U0001193E\U00011940\U00011942-\U00011943\U000119D1-\U000119D7$c$
      || $c$\U000119DA-\U000119E0\U000119E4\U00011A01-\U00011A0A\U00011A33-\U00011A39\U00011A3B-\U00011A3E\U00011A47$c$
      || $c$\U00011A51-\U00011A5B\U00011A8A-\U00011A99\U00011B60-\U00011B67\U00011C2F-\U00011C36\U00011C38-\U00011C3F\U00011C92-\U00011CA7$c$
      || $c$\U00011CA9-\U00011CB6\U00011D31-\U00011D36\U00011D3A\U00011D3C-\U00011D3D\U00011D3F-\U00011D45\U00011D47$c$
      || $c$\U00011D8A-\U00011D8E\U00011D90-\U00011D91\U00011D93-\U00011D97\U00011EF3-\U00011EF6\U00011F00-\U00011F01\U00011F03$c$
      || $c$\U00011F34-\U00011F3A\U00011F3E-\U00011F42\U00011F5A\U00013440\U00013447-\U00013455\U0001611E-\U0001612F$c$
      || $c$\U00016AF0-\U00016AF4\U00016B30-\U00016B36\U00016F4F\U00016F51-\U00016F87\U00016F8F-\U00016F92\U00016FE4$c$
      || $c$\U00016FF0-\U00016FF1\U0001BC9D-\U0001BC9E\U0001CF00-\U0001CF2D\U0001CF30-\U0001CF46\U0001D165-\U0001D169\U0001D16D-\U0001D172$c$
      || $c$\U0001D17B-\U0001D182\U0001D185-\U0001D18B\U0001D1AA-\U0001D1AD\U0001D242-\U0001D244\U0001DA00-\U0001DA36\U0001DA3B-\U0001DA6C$c$
      || $c$\U0001DA75\U0001DA84\U0001DA9B-\U0001DA9F\U0001DAA1-\U0001DAAF\U0001E000-\U0001E006\U0001E008-\U0001E018$c$
      || $c$\U0001E01B-\U0001E021\U0001E023-\U0001E024\U0001E026-\U0001E02A\U0001E08F\U0001E130-\U0001E136\U0001E2AE$c$
      || $c$\U0001E2EC-\U0001E2EF\U0001E4EC-\U0001E4EF\U0001E5EE-\U0001E5EF\U0001E6E3\U0001E6E6\U0001E6EE-\U0001E6EF$c$
      || $c$\U0001E6F5\U0001E8D0-\U0001E8D6\U0001E944-\U0001E94A$c$;
$fn$;
-- tag chars: end

-- One tag as stored: a letter or digit, then one tag character at a time, each after an optional
-- single hyphen (so no "--" and no hyphen at the end). Null is not a tag.
-- plpgsql, not sql: it keeps the planned expression for the session, so the two lists are read
-- (and the pattern compiled) once per connection, not on every call from tags_valid().
create or replace function private.tag_valid(p_tag text)
returns boolean
language plpgsql
immutable
parallel safe
set search_path = ''
as $$
begin
  return coalesce(
    char_length(p_tag) between 1 and 30
    and p_tag ~ ('^[' || private.tag_letters_and_digits() || '](-?['
                 || private.tag_letters_and_digits() || private.tag_marks() || '+#.])*$'),
    false);
end;
$$;

-- A valid tag list: at most 12 tags, no duplicates, each one private.tag_valid.
create or replace function private.tags_valid(p_tags text[])
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select p_tags is not null
     and cardinality(p_tags) <= 12
     and array_position(p_tags, null) is null
     and (select count(distinct t) = count(*) from unnest(p_tags) as t)
     and not exists (select 1 from unnest(p_tags) as t where not private.tag_valid(t));
$$;

-- Tags as stored: trimmed, spaces and underscores become hyphens, duplicates dropped (first one
-- wins), empty ones dropped. Raises invalid_input if the result breaks a limit.
-- CHANGE: a tag that is valid as it was sent is kept byte for byte; only other input is
-- lowercased, by lower(), whose case tables follow the database's locale. The app sends tags in
-- their stored form (normalizeTag, which the `ai` function's answers go through too), so what it
-- sends is what is stored, on any database.
create or replace function private.normalize_tags(p_tags text[])
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_tags text[];
begin
  if p_tags is null then
    return '{}';
  end if;
  if cardinality(p_tags) > 50 or exists (select 1 from unnest(p_tags) as x where char_length(x) > 200) then
    raise exception 'invalid_input';
  end if;

  select coalesce(array_agg(d.t order by d.first_ord), '{}')
    into v_tags
  from (
    select s.t, min(s.ord) as first_ord
    from (
      select case when private.tag_valid(h.t) then h.t else lower(h.t) end as t, h.ord
      from (
        select trim(both '-' from regexp_replace(
                 regexp_replace(private.trim_space(coalesce(u.x, '')), '[[:space:]_]+', '-', 'g'),
                 '-{2,}', '-', 'g')) as t,
               u.ord
        from unnest(p_tags) with ordinality as u(x, ord)
      ) as h
    ) as s
    where s.t <> ''
    group by s.t
  ) as d;

  if not private.tags_valid(v_tags) then
    raise exception 'invalid_input';
  end if;
  return v_tags;
end;
$$;

-- Rows written under the old rule. On a database whose locale let [[:alnum:]] take more than the
-- lists (a C library locale: a vowel sign as the first character, a circled letter), a row can
-- hold a tag that only a direct API call could have sent, never the app or the `ai` function.
-- Such a tag is dropped from its row (the row's other tags stay, in order), with a notice. On
-- this stack nothing matches.
do $$
declare
  v_profiles integer := 0;
  v_requests integer := 0;
begin
  update public.profiles p
     set tags = array(select u.t from unnest(p.tags) with ordinality as u(t, ord)
                      where private.tag_valid(u.t) order by u.ord)
   where not private.tags_valid(p.tags);
  get diagnostics v_profiles = row_count;

  if exists (select 1 from public.intro_requests r where not private.tags_valid(r.tags)) then
    -- A request's tags never change otherwise: intro_requests_guard refuses it.
    alter table public.intro_requests disable trigger intro_requests_guard;
    update public.intro_requests r
       set tags = array(select u.t from unnest(r.tags) with ordinality as u(t, ord)
                        where private.tag_valid(u.t) order by u.ord)
     where not private.tags_valid(r.tags);
    get diagnostics v_requests = row_count;
    alter table public.intro_requests enable trigger intro_requests_guard;
  end if;

  if v_profiles > 0 or v_requests > 0 then
    raise notice 'tag rule: dropped tags the new rule refuses from % profiles and % requests',
      v_profiles, v_requests;
  end if;
end;
$$;

-- A constraint is not checked again when a function it calls changes. Adding the two again
-- checks every row against the new rule; the migration fails rather than leave a row behind.
alter table public.profiles
  drop constraint profiles_tags_check,
  add constraint profiles_tags_check check (private.tags_valid(tags));
alter table public.intro_requests
  drop constraint intro_requests_tags_check,
  add constraint intro_requests_tags_check check (private.tags_valid(tags));

-- The new helpers, like every function here, start with no grants: check constraints and
-- normalize_tags() run them as the owner.
revoke all on function
  private.tag_letters_and_digits(),
  private.tag_marks(),
  private.tag_valid(text)
from public, anon, authenticated, service_role;

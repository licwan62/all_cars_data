"""US model identity experiment, never enabled by the production build."""
from __future__ import annotations
import re


def transform(row: dict[str, str], rules: dict) -> dict[str, str]:
    result = dict(row)
    if not row['DIMENSION-ID'].endswith(' US'):
        return result
    model, version = row['MODEL'], row['版本']
    for token, suffix in rules['door_tokens'].items():
        pattern = re.compile(r'\b' + re.escape(token) + r'\b', re.I)
        if pattern.search(version):
            version = pattern.sub('', version)
            if suffix and not re.search(r'\b' + re.escape(suffix) + r'\b', model, re.I):
                model += ' ' + suffix
    for token in rules['promote_version_tokens']:
        pattern = re.compile(r'\b' + re.escape(token) + r'\b', re.I)
        if pattern.search(version):
            version = pattern.sub('', version)
            if not pattern.search(model):
                model += ' ' + token
    result['MODEL'] = model
    result['版本'] = ' '.join(version.split())
    return result

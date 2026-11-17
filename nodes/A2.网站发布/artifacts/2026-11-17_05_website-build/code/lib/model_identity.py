"""Promote explicitly approved version tokens without changing source IDs."""
import re


def promote_model(model, version, tokens):
    for token in tokens:
        pattern = re.compile(r'\b' + re.escape(token) + r'\b', re.I)
        if pattern.search(version):
            version = pattern.sub('', version)
            if not pattern.search(model):
                model += ' ' + token
    return model.strip(), ' '.join(version.split())

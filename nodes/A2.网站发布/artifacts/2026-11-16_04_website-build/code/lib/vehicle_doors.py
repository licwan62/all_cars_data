"""Normalize explicit two- and four-door designations for ordinary vehicle SKUs."""
import re


def door_groups(*labels):
    return {
        f'{count}dr'
        for label in labels
        for count in re.findall(r'(?<!\w)([24])\s*[- ]?\s*(?:doors?|drs?)(?!\w)', label, re.IGNORECASE)
    }

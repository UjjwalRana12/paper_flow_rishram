"""One agent per node of the graph."""

from agents.abstract_agent import AbstractAgent
from agents.bibliography_agent import BibliographyAgent
from agents.figure_agent import FigureAgent
from agents.originality_agent import OriginalityAgent
from agents.outline_agent import OutlineAgent
from agents.smart_section_agent import SmartSectionAgent

__all__ = [
    "OutlineAgent",
    "BibliographyAgent",
    "SmartSectionAgent",
    "AbstractAgent",
    "FigureAgent",
    "OriginalityAgent",
]

"""Offline checks for the evidence-first workflow."""
import json
from pathlib import Path
from types import SimpleNamespace
import tempfile
import unittest
from unittest.mock import Mock, patch
import grounded as g


class GroundedTests(unittest.TestCase):
    def test_both_adapted_prompts_retain_sentence_object_contract(self):
        for instruction in [g.OLD,g.NEW]:
            self.assertIn('Each summary object must contain',instruction)
            self.assertIn('one sentence',instruction)

    def test_summary_has_no_search_and_resumes_without_second_call(self):
        payload={'status':'completed','output':[{'type':'message','content':[{'text':'{"summary":[]}'}]}]}
        create=Mock(return_value=SimpleNamespace(model_dump=lambda:payload))
        api=SimpleNamespace(responses=SimpleNamespace(create=create))
        with tempfile.TemporaryDirectory() as folder, patch.object(g,'RUN',Path(folder)):
            g.ask(api,'Frozen evidence','summary-baseline')
            g.ask(api,'Frozen evidence','summary-baseline')
            self.assertEqual(create.call_count,1)
            self.assertNotIn('tools',create.call_args.kwargs)
            self.assertNotIn('tool_choice',create.call_args.kwargs)

    def test_changed_evidence_is_rejected(self):
        case={'articles':[{'url':'https://example.org'}],'evidence_hash':g.ev.digest(['original'])}
        with patch.object(g.ev,'evidence',return_value=([],['changed'],True)):
            with self.assertRaisesRegex(AssertionError,'Evidence changed'):
                g.frozen_text(case)

    def test_missing_evidence_is_rejected(self):
        case={'articles':[{'url':'https://example.org'}],'evidence_hash':g.ev.digest([])}
        with patch.object(g.ev,'evidence',return_value=([],[],False)):
            with self.assertRaises(AssertionError):g.frozen_text(case)

    def test_empty_selection_is_valid_without_invented_text(self):
        case={'articles':[],'evidence_hash':g.ev.digest([])}
        with patch.object(g.ev,'evidence',return_value=([],[],False)):
            self.assertEqual(g.frozen_text(case),[])

    def test_transport_repair_preserves_prose_and_citations(self):
        text='{"summary":[{"text":"Reported claim.","citations":[1,2}]}'
        payload={'status':'completed','output':[{'type':'message','content':[{'text':text}]}]}
        api=SimpleNamespace(responses=SimpleNamespace(create=Mock(return_value=SimpleNamespace(model_dump=lambda:payload))))
        with tempfile.TemporaryDirectory() as folder, patch.object(g,'RUN',Path(folder)):
            result,meta=g.ask(api,'test','summary-baseline')
            self.assertEqual(result['summary'],[{'text':'Reported claim.','citations':[1,2]}])
            self.assertIn('local_parse_repair',meta)
            raw=json.loads(next((Path(folder)/'.cache/responses/summary-baseline').glob('*.json')).read_text())
            self.assertEqual(raw['output'][0]['content'][0]['text'],text)


if __name__=='__main__':unittest.main()

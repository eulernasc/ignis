import json
import unittest
from unittest.mock import patch
import lab

class LabTests(unittest.TestCase):
    def test_valid_actions_are_local_templates(self):
        result = lab.validate(lab.CASES["SYN-01"], '{"actions":["CHECK_TARGET","CHECK_DRIVING"]}')
        self.assertEqual(result[0]["status"], "hipotese_a_verificar")
        self.assertIn("meta", result[0]["tratativa"])

    def test_reject_unverified_maintenance(self):
        with self.assertRaises(ValueError):
            lab.validate(lab.CASES["SYN-01"], '{"actions":["CHECK_MAINTENANCE"]}')

    def test_maintenance_review_allowed_with_evidence(self):
        self.assertEqual(len(lab.validate(lab.CASES["SYN-03"], '{"actions":["CHECK_MAINTENANCE"]}')), 1)

    def test_data_quality_first(self):
        for actions in [["CHECK_CONTEXT"], ["CHECK_MEASUREMENTS"], ["CHECK_MEASUREMENTS","CHECK_DRIVING"]]:
            with self.assertRaises(ValueError):
                lab.validate(lab.CASES["SYN-02"], json.dumps({"actions":actions}))
        self.assertEqual(len(lab.validate(lab.CASES["SYN-02"], '{"actions":["CHECK_MEASUREMENTS","CHECK_CONTEXT"]}')), 2)

    def test_reject_invented_fields_and_duplicates(self):
        for raw in ['{"actions":["CHECK_TARGET"],"cause":"engine"}','{"actions":["CHECK_TARGET","CHECK_TARGET"]}','{"actions":["invented"]}','not JSON','{"actions":[]}']:
            with self.assertRaises(ValueError):
                lab.validate(lab.CASES["SYN-01"], raw)

    def test_fixture_only_pipeline(self):
        result = lab.evaluate(lambda _: '{"actions":["CHECK_MEASUREMENTS","CHECK_CONTEXT"]}')
        self.assertEqual(len(result["results"]), 3)
        self.assertTrue(all(x["accepted"] for x in result["results"]))
        self.assertFalse(result["operational_approval"])

    def test_invalid_inference_fails_closed(self):
        result = lab.evaluate(lambda _: 'invalid')
        self.assertFalse(any(x["accepted"] for x in result["results"]))
        self.assertTrue(all("investigations" not in x for x in result["results"]))

    @patch("lab.http.client.HTTPConnection")
    def test_only_loopback_no_redirect(self, http):
        conn = http.return_value
        conn.getresponse.return_value.status = 302
        with self.assertRaises(ValueError):
            lab.local_model(lab.request_for(lab.CASES["SYN-01"]))
        http.assert_called_once_with("127.0.0.1",8091,timeout=180)
        conn.close.assert_called_once()
        self.assertEqual(conn.request.call_args.args[:2],("POST","/v1/chat/completions"))

if __name__ == "__main__":
    unittest.main()

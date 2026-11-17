from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'lib'))
from model_identity import promote_model


def test_approved_model_promotions_are_idempotent():
    for model, version, expected in [('Wrangler','2dr JL',('Wrangler 2dr','JL')),
                                     ('F-150','Raptor R',('F-150 Raptor','R')),
                                     ('Bronco','4dr Raptor',('Bronco Raptor','4dr')),
                                     ('Wrangler','4dr JLU',('Wrangler','4dr JLU')),
                                     ('Challenger','Widebody',('Challenger','Widebody'))]:
        result=promote_model(model,version,['2dr','Raptor'])
        assert result==expected
        assert promote_model(*result,['2dr','Raptor'])==result


def test_no_partial_token_promotion():
    assert promote_model('Example','Raptorial',['Raptor'])==('Example','Raptorial')
